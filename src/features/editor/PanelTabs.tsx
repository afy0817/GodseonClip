// 5-tab strip at the top of the editor inspector: [구간] [화면] [가리기] [PIP] | [내보내기].

import { useRef } from "react";
import { useT } from "../../lib/i18n/I18n";
import { nextTab, PANEL_TABS, type PanelTab, type TabBadge } from "./panelView";

interface Props {
  active: PanelTab;
  badges: Record<PanelTab, TabBadge>;
  onSelect: (tab: PanelTab) => void;
}

export function tabId(tab: PanelTab): string {
  return `ed-tab-${tab}`;
}

export function tabPanelId(tab: PanelTab): string {
  return `ed-panel-${tab}`;
}

const EDIT_TABS: readonly PanelTab[] = ["range", "picture", "masks", "overlays"];

export function PanelTabs({ active, badges, onSelect }: Props) {
  const t = useT();
  const w = t.panelTabs;
  const refs = useRef<Partial<Record<PanelTab, HTMLButtonElement | null>>>({});

  const onKeyDown = (tab: PanelTab, key: string) => {
    const target = nextTab(tab, key);
    if (!target) return false;
    onSelect(target);
    refs.current[target]?.focus();
    return true;
  };

  const renderTab = (tab: PanelTab, emphasis = false) => {
    const selected = active === tab;
    const badge = badges[tab];
    const name = w[tab];
    const ariaLabel = typeof badge === "number" ? w.withCount(name, badge) : badge === "on" ? w.withOn(name) : undefined;
    return (
      <button
        key={tab}
        ref={(el) => {
          refs.current[tab] = el;
        }}
        id={tabId(tab)}
        type="button"
        role="tab"
        aria-selected={selected}
        aria-controls={tabPanelId(tab)}
        aria-label={ariaLabel}
        tabIndex={selected ? 0 : -1}
        className={`ed-tab${selected ? " on" : ""}${emphasis ? " export" : ""}`}
        onClick={() => onSelect(tab)}
        onKeyDown={(e) => {
          if (onKeyDown(tab, e.key)) e.preventDefault();
        }}
      >
        <span>{name}</span>
        {typeof badge === "number" && (
          <span className="ed-tab-count mono" aria-hidden="true">
            {badge}
          </span>
        )}
        {badge === "on" && <span className="ed-tab-dot" aria-hidden="true" />}
      </button>
    );
  };

  // PANEL_TABS guarantees the exact 5 tabs; split 4 edit tabs | export tab visually.
  void PANEL_TABS;
  return (
    <div className="ed-tabs" role="tablist" aria-label={w.label}>
      <div className="ed-tabs-edit">{EDIT_TABS.map((tab) => renderTab(tab))}</div>
      <span className="ed-tabs-sep" aria-hidden="true" />
      {renderTab("export", true)}
    </div>
  );
}
