// The guide of the HLA and TCR motifs page (the old Viewer's illustrated guide, help_guide.R): the text of the Info
// button of the page, a rail of topics on the left and the topic on the right, and the texts of the info buttons of
// the settings (Evidence status, Additional parameters, Cohort filters). The text and the schematics are the old
// ones as they were (the files of ./guide are made from the old source by tools/reference/export_hla_guide.R) and
// are a static resource of this repository, so they are set as HTML.
import type { VNode } from "preact";
import { useId, useState } from "preact/hooks";
import {
  ADDITIONAL_PARAMETERS_HTML,
  ADDITIONAL_PARAMETERS_TITLE,
  EVIDENCE_STATUS_HTML,
  EVIDENCE_STATUS_TITLE,
  GROUP_FILTERS_INFO,
  GUIDE_PICK_TOPIC,
  GUIDE_TABS,
  GUIDE_WARNING_HTML,
} from "./guide/index";

export const GUIDE_TITLE = "HLA & TCR Motifs — guide";

/** The title of the dialog of each info button of the settings. */
export const EVIDENCE_TITLE = EVIDENCE_STATUS_TITLE;
export const APPEARANCE_TITLE = ADDITIONAL_PARAMETERS_TITLE;
export const GROUP_FILTERS_TITLE = GROUP_FILTERS_INFO.title;

/** The guide: the boundary of the page on top, the topics on the left, the chosen topic on the right. */
export function HlaGuide(): VNode {
  const uid = useId();
  const [id, setId] = useState<string>(GUIDE_TABS[0]?.id ?? "");
  const topic = GUIDE_TABS.find((t) => t.id === id) ?? GUIDE_TABS[0];
  return (
    <div class="cnx-hla-guide">
      <div class="alert alert-warning cnx-hla-guide-banner" role="note" dangerouslySetInnerHTML={{ __html: GUIDE_WARNING_HTML }} />
      <p class="cnx-hla-guide-pick">{GUIDE_PICK_TOPIC}</p>
      <div class="cnx-hla-guide-body">
        <div class="cnx-hla-guide-tabs" role="tablist" aria-orientation="vertical" aria-label="Topics">
          {GUIDE_TABS.map((t) => (
            <button key={t.id} type="button" role="tab" id={`${uid}-tab-${t.id}`} aria-selected={t.id === topic?.id} aria-controls={`${uid}-pane`} data-topic={t.id} onClick={() => setId(t.id)}>
              {t.title}
            </button>
          ))}
        </div>
        {topic !== undefined && <div key={topic.id} class="cnx-hla-guide-pane" role="tabpanel" id={`${uid}-pane`} aria-labelledby={`${uid}-tab-${topic.id}`} dangerouslySetInnerHTML={{ __html: topic.html }} />}
      </div>
    </div>
  );
}

/** What the Info button of the page gives to `PageHeader`: the title and the guide. */
export function guideInfo(): { title: string; body: VNode; closeAfterBody: boolean } {
  return { title: GUIDE_TITLE, body: <HlaGuide />, closeAfterBody: true };
}

function InfoHtml({ html }: { html: string }): VNode {
  return <div class="cnx-hla-info" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** The text of the info button of "Evidence status". */
export function EvidenceInfo(): VNode {
  return <InfoHtml html={EVIDENCE_STATUS_HTML} />;
}

/** The text of the info button of "Additional parameters" (the display-only controls). */
export function AppearanceInfo(): VNode {
  return <InfoHtml html={ADDITIONAL_PARAMETERS_HTML} />;
}

/** The text of the info button of the cohort filters. */
export function GroupFiltersInfo(): VNode {
  return <InfoHtml html={GROUP_FILTERS_INFO.html} />;
}
