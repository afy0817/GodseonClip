// The main window's side of 우클릭 / 다음으로 열기:
// - `useQuickList`: files handed to the 일괄 변환 list (`takeQuickList` / `quick-list`).
// - `useQuickOpen`: a single file handed to the editor (`takeQuickOpen` / `quick-open`).

import { useEffect, useRef } from "react";
import { api, onQuickList, onQuickOpen } from "../../lib/ipc";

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

export function useQuickOpen(onOpen: (path: string) => void) {
  const handler = useRef(onOpen);
  handler.current = onOpen;
  useEffect(() => {
    let alive = true;
    const take = () =>
      api
        .takeQuickOpen()
        .then((path) => alive && path && handler.current(path))
        .catch(() => {});
    void take();
    const unlisten = onQuickOpen(() => void take());
    return () => {
      alive = false;
      void unlisten.then((f) => f());
    };
  }, []);
}
