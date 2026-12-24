import { Button } from "@openbark/ui";
import { ArrowLeft, Signpost } from "lucide-react";
import { useState } from "react";
import { HelpGuide } from "../components/HelpGuide";
import { HelpSheet } from "../components/WatchHow";
import { useApp } from "../context";
import { clock, helpTopic, shownTopics, videoInfo } from "../help/topics";
import { useT } from "../i18n";
import { useMediaQuery } from "../useMediaQuery";

/**
 * Help: short walkthrough videos of the real app (recorded by
 * e2e/help-videos.mjs) with the same steps written out. The list says what
 * each one covers and how long it is. Beside it on a wide window, the chosen
 * walkthrough; below 1024 px a walkthrough opens in a sheet. Videos ship with
 * the app (public/help), so help works offline.
 */
export function Help() {
  const app = useApp();
  const t = useT();
  const narrow = useMediaQuery("(max-width: 1023px)");
  const [chosen, setChosen] = useState<string | undefined>(shownTopics[0]?.id);
  const [sheet, setSheet] = useState<string | null>(null);
  const topic = helpTopic(chosen ?? "") ?? shownTopics[0];
  const inSheet = sheet ? helpTopic(sheet) : undefined;

  return (
    <div className="screen help">
      <header className="screen-head">
        <div className="head-title">
          {/* Phones reach Help from Settings: the way back (§9). */}
          <Button variant="ghost" size="compact" className="back-to-settings" onClick={() => app.navigate({ screen: "settings" })}>
            <ArrowLeft size={16} aria-hidden />
            {t("Settings")}
          </Button>
          <h1>{t("Help")}</h1>
        </div>
        {/* The computer's setup walkthrough again (ADR-0034). */}
        {app.status?.profile !== "ios" && (
          <div className="head-actions">
            <Button variant="ghost" onClick={() => app.setSettings({ showSetup: "full" })}>
              <Signpost size={20} aria-hidden />
              {t("Run setup again")}
            </Button>
          </div>
        )}
      </header>
      <div className="help-grid">
        <nav className="help-topics" aria-label={t("Help topics")}>
          <ol>
            {shownTopics.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  className="help-topic"
                  aria-current={!narrow && x.id === topic?.id ? "true" : undefined}
                  aria-haspopup={narrow ? "dialog" : undefined}
                  onClick={() => (narrow ? setSheet(x.id) : setChosen(x.id))}
                >
                  <span className="help-topic-text">
                    <span className="help-topic-title">{t(x.title)}</span>
                    <span className="small muted">{t(x.summary)}</span>
                  </span>
                  <span className="mono small faint help-topic-time">{clock(videoInfo(x.id)?.seconds ?? 0)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        {!narrow && topic && (
          <article className="help-body">
            <h2>{t(topic.title)}</h2>
            <HelpGuide key={topic.id} topic={topic} />
          </article>
        )}
      </div>
      {inSheet && <HelpSheet key={inSheet.id} topic={inSheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
