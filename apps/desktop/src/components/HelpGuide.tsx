import { useApp } from "../context";
import { stepText, videoInfo, type HelpTopic } from "../help/topics";
import { useT } from "../i18n";
import { isIos } from "../visits";
import { HelpVideo } from "./HelpVideo";

/**
 * One walkthrough: what it covers, its notice (a preview's "test data only"
 * comes before the video), the video and the same steps in words. Help and
 * the Watch how sheet both show it; the heading is theirs.
 */
export function HelpGuide({ topic }: { topic: HelpTopic }) {
  const app = useApp();
  const t = useT();
  return (
    <>
      <p className="muted">{t(topic.summary)}</p>
      {topic.notice && (
        <p className="ob-notice" data-tone="warn">
          {t(topic.notice)}
        </p>
      )}
      <HelpVideo key={topic.id} id={topic.id} title={t(topic.title)} seconds={videoInfo(topic.id)?.seconds} />
      {app.settings.uiLanguage !== "en" && (
        <p className="small faint">{t("The videos are in English; the steps below are in your language.")}</p>
      )}
      <ol className="help-steps">
        {topic.steps.map((s) => (
          <li key={s}>{t(stepText(s, isIos(app.status)))}</li>
        ))}
      </ol>
    </>
  );
}
