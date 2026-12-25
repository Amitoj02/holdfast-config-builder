import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ForwardedRef,
} from "react";

import { Layout } from "./editor/Layout";
import type { ConfigBuilderHandle, ConfigBuilderProps } from "./props";
import { createActions } from "./state/actions";
import { EditorContext, type Editor } from "./state/context";
import { isDirty, outlineOf } from "./state/select";
import type { Snapshot } from "./state/snapshot";
import { EditorStore, type Host } from "./state/store";
import { WaitingContext } from "./ui";

/** The editor. It fills the element around it, which needs a position and a height. */
export const ConfigBuilder = forwardRef<ConfigBuilderHandle, ConfigBuilderProps>(
  function ConfigBuilder(props, ref) {
    const host: Host = { ...props, finish: props.finish ?? "export" };
    // Another document starts over, with a history and a view of its own.
    return <Document key={props.documentKey} host={host} handle={ref} />;
  },
);

function Document({ host, handle }: { host: Host; handle: ForwardedRef<ConfigBuilderHandle> }) {
  const [store] = useState(() => new EditorStore(host));
  const [actions] = useState(() => createActions(store));
  const { baseline } = host;
  useEffect(() => {
    store.setHost(host);
  });
  useEffect(() => {
    if (baseline) store.setBaseline(baseline);
  }, [store, baseline]);

  useImperativeHandle(
    handle,
    () => ({
      isDirty: () => store.hasUnwritten || isDirty(store.get()),
      getFiles: (options) => {
        store.finishBox();
        const { doc } = store.get();
        return (options?.withoutSecrets ? store.toKeep(doc) : doc).files;
      },
      getBaseline: (options) => {
        const { base, doc } = store.get();
        if (!options?.withoutSecrets) return base.files;
        const { name, files } = store.toKeep(base);
        return { ...files, name: base.name === doc.name ? undefined : name };
      },
      replaceFiles: (files, { undoName }) => void store.open(files, { label: undoName }),
      save: () => store.save(),
      openReview: actions.openReview,
      undo: store.undo,
      redo: store.redo,
    }),
    [store, actions],
  );
  useTellPage(store);

  const editor = useMemo<Editor>(() => ({ store, actions, host }), [store, actions, host]);
  return (
    <EditorContext.Provider value={editor}>
      <WaitingContext.Provider value={store.wait}>
        <Layout />
      </WaitingContext.Provider>
    </EditorContext.Provider>
  );
}

/** Calls `onChange` once at the start and after every change, but not when only the view changes. */
function useTellPage(store: EditorStore): void {
  const told = useRef<Snapshot | null>(null);
  useEffect(() => {
    const tell = () => {
      const now = store.get();
      const last = told.current;
      const isSame =
        last !== null &&
        last.doc === now.doc &&
        last.base === now.base &&
        last.kept === now.kept &&
        isDirty(last) === isDirty(now);
      if (isSame) return;
      told.current = now;
      store.tellPage({ ...outlineOf(now), name: store.cover(now.doc.name) });
    };
    tell();
    return store.subscribe(tell);
  }, [store]);
}
