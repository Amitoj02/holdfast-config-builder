import {
  openDoc,
  sampleConfig,
  withoutSecrets,
  type ConfigFiles,
} from "holdfast-config-builder/core";
import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";

import type {
  Baseline,
  ConfigBuilderHandle,
  ConfigBuilderProps,
} from "../../../packages/holdfast-config-builder/src/react/props";

interface Step {
  readonly name: string;
  readonly files: ConfigFiles;
  readonly baseline: Baseline;
  /** What the config was called in `baseline`. */
  readonly before: string;
}

/** What a person does in the editor. */
export interface StandIn {
  readonly props: ConfigBuilderProps;
  /** Changes the text of the main file. */
  type(text: string): void;
  rename(name: string): void;
  /** Opens a file or starts a new config, which the review then compares with. */
  open(files: ConfigFiles): void;
  undo(): void;
  redo(): void;
  download(): void;
  text(): string;
}

/** The editors on the page, the newest last. */
export const editors: StandIn[] = [];

export const SAMPLE = sampleConfig();

export const config = (text: string, entry = SAMPLE.files.entry): ConfigFiles => ({
  entry,
  files: [{ name: entry, text }],
});

/** Set `text` to have somebody type it before the editor calls the page for the first time. */
export const early: { text: string | null } = { text: null };

/**
 * Keeps the promises of the real editor towards the page, without its screens: when it calls the
 * page, what an undo brings back and what it hands out.
 */
export const StandInEditor = forwardRef<ConfigBuilderHandle, ConfigBuilderProps>(
  function StandInEditor(props, ref) {
    const { files = SAMPLE.files, name = SAMPLE.name } = props;
    const baseline: Baseline = props.baseline ?? files;
    const first: Step = { name, files, baseline, before: baseline.name ?? name };
    if (files.files[0]?.text === "stop") throw new Error("This config stops the editor.");
    const own = useRef({ steps: [first], at: 0, clean: files });
    const now = () => own.current.steps[own.current.at]!;
    /** What is a password in one of the two versions is hidden in both. */
    const covered = (version: ConfigFiles) => {
      const { files, baseline } = now();
      const secrets = [files, baseline].flatMap((each) => [...openDoc(each).oldSecrets]);
      return withoutSecrets(version, new Set(secrets));
    };

    const tell = () => {
      const { name, files, baseline } = now();
      const changed = files === baseline || same(files, baseline) ? [] : [files.entry];
      props.onChange?.({
        name,
        isDirty: !same(files, own.current.clean),
        changes: changed.length,
        mustFix: 0,
        newMustFix: 0,
        worthALook: 0,
        changedFiles: changed,
      });
    };
    const go = (step: Step) => {
      own.current.steps = [...own.current.steps.slice(0, own.current.at + 1), step];
      own.current.at++;
      tell();
    };
    const move = (by: number) => {
      own.current.at += by;
      tell();
    };

    useImperativeHandle(ref, () => ({
      isDirty: () => !same(now().files, own.current.clean),
      getFiles: (options) => (options?.withoutSecrets ? covered(now().files) : now().files),
      getBaseline: (options) => {
        const { name, baseline, before } = now();
        if (!options?.withoutSecrets) return baseline;
        return { ...covered(baseline), name: before === name ? undefined : before };
      },
      replaceFiles: (files) => go({ ...now(), files }),
      save: async () => false,
      openReview: () => {},
      undo: () => move(-1),
      redo: () => move(1),
    }));

    useEffect(() => {
      const standIn: StandIn = {
        props,
        type: (text) => go({ ...now(), files: config(text, now().files.entry) }),
        rename: (name) => go({ ...now(), name }),
        open: (files) => {
          own.current.clean = files;
          go({ name: files.entry, files, baseline: files, before: files.entry });
        },
        undo: () => move(-1),
        redo: () => move(1),
        download: () => {
          own.current.clean = now().files;
          tell();
        },
        text: () => now().files.files[0]!.text,
      };
      editors.push(standIn);
      if (early.text === null) tell();
      else standIn.type(early.text);
      return () => void editors.splice(editors.indexOf(standIn), 1);
      // The editor calls the page once after it opened, and never again without a change.
      // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
    }, []);

    return <section>{props.brand as ReactNode}</section>;
  },
);

const same = (a: ConfigFiles, b: ConfigFiles) => JSON.stringify(a) === JSON.stringify(b);
