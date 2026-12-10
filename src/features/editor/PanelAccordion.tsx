import type { KeyboardEvent, ReactNode } from "react";
import { useT } from "../../lib/i18n/I18n";
import { ChevronDownIcon } from "./icons";
import { nextSection, type PanelSection, type SectionBadge } from "./panelView";

export const sectionHeadId = (section: PanelSection) => `ed-acc-head-${section}`;
export const sectionBodyId = (section: PanelSection) => `ed-acc-body-${section}`;

interface Props {
  section: PanelSection;
  sections: readonly PanelSection[];
  title: string;
  badge: SectionBadge;
  open: boolean;
  onToggle: () => void;
  action?: ReactNode;
  children: ReactNode;
}

/**
 * One collapsible section of the right-hand editor drawer. Clicking the title bar toggles its body;
 * ArrowUp · ArrowDown · Home · End move focus between section headers without interfering with the
 * player's ArrowLeft · ArrowRight frame step shortcuts.
 */
export function PanelAccordion({ section, sections, title, badge, open, onToggle, action, children }: Props) {
  const w = useT().panelTabs;
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const to = nextSection(sections, section, e.key);
    if (!to) return;
    e.preventDefault();
    document.getElementById(sectionHeadId(to))?.focus();
  };
  const label = badge === null ? title : badge === "on" ? w.withOn(title) : w.withCount(title, badge);
  return (
    <section className={open ? "ed-acc open" : "ed-acc"} data-section={section}>
      <div className="ed-acc-bar">
        <button
          id={sectionHeadId(section)}
          type="button"
          className="ed-acc-toggle"
          aria-expanded={open}
          aria-controls={sectionBodyId(section)}
          aria-label={label}
          onClick={onToggle}
          onKeyDown={onKeyDown}
        >
          <span className="ed-acc-chevron" aria-hidden="true">
            <ChevronDownIcon />
          </span>
          <span className="ed-acc-title">{title}</span>
          {badge !== null && (
            <span className={badge === "on" ? "ed-tab-badge on" : "ed-tab-badge"} aria-hidden="true">
              {badge === "on" ? "" : badge}
            </span>
          )}
        </button>
        {action && <div className="ed-acc-action">{action}</div>}
      </div>
      <div id={sectionBodyId(section)} className="ed-acc-body" role="region" aria-labelledby={sectionHeadId(section)} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
