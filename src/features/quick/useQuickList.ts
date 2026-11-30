// The main window's side of 우클릭 변환: files the small 변환 창 handed over with "일괄 변환에서 열기"
// (no 대표 프리셋) — taken when the app starts and on each `quick-list`, for the 일괄 변환 list.

import { useEffect, useRef } from "react";
import { api, onQuickList } from "../../lib/ipc";

export function useQuickList(onList: (paths: string[]) => void) {
  const handler = useRef(onList);
  handler.current = onList;
  useEffect(() => {
    let alive = true;
    const take = () =>
      api
        .takeQuickList()
        .then((paths) => alive && paths.length > 0 && handler.current(paths))
        .catch(() => {});
    void take();
    const unlisten = onQuickList(() => void take());
    return () => {
      alive = false;
      void unlisten.then((f) => f());
    };
  }, []);
}
