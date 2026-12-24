import { Button } from "@openbark/ui";
import { Maximize, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { clock } from "../help/topics";
import { useT } from "../i18n";

/**
 * Whether the app is showing its dark theme: the explicit choice on <html>
 * (data-theme), else the system's prefers-color-scheme. Follows changes to either.
 */
function useDarkTheme(): boolean {
  const read = () => {
    const chosen = document.documentElement.getAttribute("data-theme");
    if (chosen === "dark") return true;
    if (chosen === "light") return false;
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  };
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const update = () => setDark(read());
    const attrs = new MutationObserver(update);
    attrs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    media?.addEventListener?.("change", update);
    return () => {
      attrs.disconnect();
      media?.removeEventListener?.("change", update);
    };
  }, []);
  return dark;
}

/** What the recordings are (e2e/help-encode.mjs). */
const TYPE = 'video/webm; codecs="vp9"';

/** iPhone web views have no element full screen, only the video's own player. */
type IosVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * A walkthrough video with a flat play and scrub bar. Chromium's built-in
 * controls draw a gradient over the frame (§3.5), so they're not used. Each
 * walkthrough is recorded in both themes (<id>.webm and <id>-dark.webm) and
 * plays in the one the app is showing (§3.4); if the dark recording is
 * missing, the light one plays. Until it's first played, a solid surface
 * covers the frame and nothing is loaded: `seconds` says how long it is. It
 * never starts by itself.
 *
 * Play reads the whole file (2 MB at most) before it starts. The desktop
 * app's own scheme answers with whole files, never a part of one, and a
 * browser can't move about in a video it can't ask for parts of; from memory,
 * the scrub bar works everywhere.
 */
export function HelpVideo({ id, title, seconds = 0 }: { id: string; title: string; seconds?: number }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const dark = useDarkTheme();
  const [darkMissing, setDarkMissing] = useState(false);
  const src = dark && !darkMissing ? `help/${id}-dark.webm` : `help/${id}.webm`;
  /** The file read into memory, as a blob: address. */
  const [file, setFile] = useState<string | null>(null);
  /** Play was pressed: start once the file is in, whichever theme's it is. */
  const wanted = useRef(false);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const duration = loaded || seconds;

  const start = () => void video.current?.play()?.catch(() => {});
  const play = () => {
    // "" is a plain no: some iPhones have no decoder for these. Playing one
    // would then wait for ever, without an error.
    if (video.current?.canPlayType(TYPE) === "") {
      setFailed(true);
      return;
    }
    wanted.current = true;
    if (file) start();
    else read();
  };
  const reading = useRef<AbortController | null>(null);
  const read = () => {
    if (reading.current) return;
    const stop = new AbortController();
    reading.current = stop;
    fetch(src, { signal: stop.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(
        (bytes) => !stop.signal.aborted && setFile(URL.createObjectURL(new Blob([bytes], { type: "video/webm" }))),
        // The element can still try the file itself, and says if it can't.
        () => {
          if (stop.signal.aborted) return;
          reading.current = null;
          start();
        },
      );
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) play();
    else {
      wanted.current = false;
      v.pause();
    }
  };
  const fullScreen = () => {
    const v = video.current as IosVideo | null;
    if (!v) return;
    if (v.requestFullscreen) void v.requestFullscreen().catch(() => {});
    else v.webkitEnterFullscreen?.();
  };
  // Another theme's recording, or gone from the screen: let the file go.
  useEffect(() => {
    if (wanted.current) read();
    return () => {
      reading.current?.abort();
      reading.current = null;
      setFile(null);
    };
    // Only when the recording changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  useEffect(() => {
    if (!file) return;
    if (wanted.current) start();
    return () => URL.revokeObjectURL(file);
  }, [file]);

  if (failed) {
    return (
      <p className="ob-notice" role="status">
        {t("This video can't play here. The steps below cover the same things.")}
      </p>
    );
  }

  return (
    <figure className="help-player" data-started={started || undefined}>
      <div className="help-frame">
        <video
          ref={video}
          className="help-video"
          src={file ?? src}
          muted
          preload="none"
          playsInline
          aria-label={title}
          onClick={toggle}
          onPlay={() => {
            setStarted(true);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            wanted.current = false;
            setPlaying(false);
          }}
          onError={() => {
            if (dark && !darkMissing) setDarkMissing(true);
            else setFailed(true);
          }}
          onLoadedMetadata={(e) => setLoaded(e.currentTarget.duration)}
          onDurationChange={(e) => setLoaded(e.currentTarget.duration)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        />
        {!started && (
          <div className="help-cover">
            <Button variant="primary" onClick={toggle}>
              <Play size={20} aria-hidden />
              {t("Play video")}
            </Button>
            {duration > 0 && <span className="mono faint">{clock(duration)}</span>}
          </div>
        )}
      </div>
      <div className="help-controls">
        <Button
          variant="ghost"
          size="compact"
          className="help-control"
          onClick={toggle}
          aria-label={playing ? t("Pause video") : t("Play video")}
        >
          {playing ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
        </Button>
        <input
          type="range"
          className="help-scrub"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          disabled={!loaded}
          aria-label={t("Video position")}
          aria-valuetext={`${clock(time)} / ${clock(duration)}`}
          onChange={(e) => {
            const v = video.current;
            if (!v) return;
            v.currentTime = Number(e.target.value);
            setTime(v.currentTime);
          }}
        />
        <span className="mono faint help-time">{`${clock(time)} / ${clock(duration)}`}</span>
        <Button
          variant="ghost"
          size="compact"
          className="help-control"
          onClick={fullScreen}
          // The iPhone's own player opens only once the video is in.
          disabled={!loaded}
          aria-label={t("Full screen")}
        >
          <Maximize size={20} aria-hidden />
        </Button>
      </div>
    </figure>
  );
}
