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
 */
export function HelpVideo({ id, title, seconds = 0 }: { id: string; title: string; seconds?: number }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const dark = useDarkTheme();
  const [darkMissing, setDarkMissing] = useState(false);
  const src = dark && !darkMissing ? `help/${id}-dark.webm` : `help/${id}.webm`;
  /** Play was pressed: carry on in the light recording if the dark one can't load. */
  const wanted = useRef(false);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const duration = loaded || seconds;

  const play = () => {
    wanted.current = true;
    void video.current?.play()?.catch(() => {});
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
  useEffect(() => {
    if (darkMissing && wanted.current) play();
  }, [darkMissing]);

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
          src={src}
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
        <Button variant="ghost" size="compact" className="help-control" onClick={fullScreen} aria-label={t("Full screen")}>
          <Maximize size={20} aria-hidden />
        </Button>
      </div>
    </figure>
  );
}
