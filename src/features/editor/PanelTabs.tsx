import type { KeyboardEvent } from "react";
import { useT } from "../../lib/i18n/I18n";
import { nextTab, PANEL_TABS, type PanelTab, type TabBadge } from "./panelView";

/** The id of a tab's button and of its panel (`aria-controls` · `aria-labelledby`). */
export const tabId = (tab: PanelTab) => `ed-tab-${tab}`;
export const tabPanelId = (tab: PanelTab) => `ed-tabpanel-${tab}`;

interface Props {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  badges: Record<PanelTab, TabBadge>;
}

/**
 * The panel's tab strip, flush under the header: one big group at a time (panelView.ts). A badge
 * says what a hidden tab holds. ← · → · Home · End move between the tabs while one has focus (and
 * are then not the player's frame steps: the window's shortcuts skip a key already handled).
 */
export function PanelTabs({ tab, onTab, badges }: Props) {
  const t = useT();
  const w = t.panelTabs;
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const to = nextTab(tab, e.key);
    if (!to) return;
    e.preventDefault();
    onTab(to);
    document.getElementById(tabId(to))?.focus();
  };
  return (
    <div className="ed-tabs" role="tablist" aria-label={w.label}>
      {PANEL_TABS.map((k) => {
        const badge = badges[k];
        const name = w[k];
        return (
          <button
            key={k}
            id={tabId(k)}
            type="button"
            role="tab"
            aria-selected={tab === k}
            aria-controls={tabPanelId(k)}
            aria-label={badge === null ? name : badge === "on" ? w.withOn(name) : w.withCount(name, badge)}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => onTab(k)}
            onKeyDown={onKeyDown}
          >
            <span>{name}</span>
            {badge !== null && (
              <span className={badge === "on" ? "ed-tab-badge on" : "ed-tab-badge"} aria-hidden="true">
                {badge === "on" ? "" : badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
