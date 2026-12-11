// Unified single-row workspace header (46px): left slot, optional center slot, right slot + live Activity Pill.

import type { ReactNode } from "react";
import { NotifyButton } from "../notify/Notify";

interface Props {
  /** Whether this screen is currently visible (only its header renders the open notification panel). */
  active?: boolean;
  /** Left content (file open + filename hover info, or workspace heading). */
  left?: ReactNode;
  /** Optional center content (editor stage view toggle). */
  center?: ReactNode;
  /** Right actions placed before the Activity Pill. */
  right?: ReactNode;
  /** Hide the live activity pill on screens that already show full queue controls. */
  hideActivity?: boolean;
}

export function TopBar({ active = true, left, center, right, hideActivity = false }: Props) {
  return (
    <header className="ed-top">
      <div className="ed-top-left">{left}</div>
      {center && <div className="ed-top-center">{center}</div>}
      <div className="ed-actions">
        {right}
        {!hideActivity && <NotifyButton active={active} />}
      </div>
    </header>
  );
}
