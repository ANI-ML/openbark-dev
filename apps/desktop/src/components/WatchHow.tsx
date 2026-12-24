import { Button, Sheet } from "@openbark/ui";
import { CirclePlay, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { helpTopic, type HelpTopic } from "../help/topics";
import { useT } from "../i18n";
import { HelpGuide } from "./HelpGuide";

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), a[href], select:not([disabled])';

/**
 * A walkthrough in a sheet, over whatever the person was doing: nothing on
 * the screen behind it is lost. Focus moves into it, stays in it, and goes
 * back where it was when it closes.
 */
export function HelpSheet({ topic: first, onClose }: { topic: HelpTopic; onClose: () => void }) {
  const t = useT();
  const [topic, setTopic] = useState(first);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const next = topic.next ? helpTopic(topic.next) : undefined;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.();
  }, []);
  // The title takes focus, so a screen reader starts with what this is.
  useEffect(() => {
    heading.current?.focus();
    if (body.current) body.current.scrollTop = 0;
  }, [topic]);

  /** Tab goes round inside the sheet. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Tab") return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const from = items[0];
    const to = items[items.length - 1];
    if (!from || !to) return;
    const at = document.activeElement;
    if (e.shiftKey && (at === from || at === heading.current)) {
      e.preventDefault();
      to.focus();
    } else if (!e.shiftKey && at === to) {
      e.preventDefault();
      from.focus();
    }
  };

  return createPortal(
    <Sheet label={t(topic.title)} onClose={onClose} className="help-sheet">
      {(close) => (
        <div className="help-sheet-in" onKeyDown={onKeyDown}>
          <header className="sheet-head">
            <h2 ref={heading} tabIndex={-1}>
              {t(topic.title)}
            </h2>
            <button type="button" className="icon-btn" aria-label={t("Close")} onClick={close}>
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="sheet-body" ref={body}>
            <HelpGuide topic={topic} />
            {next && (
              <Button variant="ghost" className="watch-how" onClick={() => setTopic(next)}>
                <CirclePlay size={20} aria-hidden />
                {t("Next: {title}", { title: t(next.title) })}
              </Button>
            )}
          </div>
        </div>
      )}
    </Sheet>,
    document.body,
  );
}

/**
 * "Watch how", beside the thing it explains: opens that walkthrough's video
 * and steps in a sheet. The video isn't loaded until it's played. Nothing
 * shows while the topic's recording isn't in this version (help/videos.json).
 */
export function WatchHow({ topic: id }: { topic: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const topic = helpTopic(id);
  if (!topic) return null;
  return (
    <>
      <Button
        variant="ghost"
        className="watch-how"
        aria-haspopup="dialog"
        aria-label={t("Watch how: {title}", { title: t(topic.title) })}
        onClick={() => setOpen(true)}
      >
        <CirclePlay size={20} aria-hidden />
        {t("Watch how")}
      </Button>
      {open && <HelpSheet topic={topic} onClose={() => setOpen(false)} />}
    </>
  );
}
