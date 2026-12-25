/** Helpers for tests of the whole editor: put it on the page in any width, and use it. */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createRef, StrictMode } from "react";
import { afterEach, vi } from "vitest";

import { ConfigBuilder } from "../../src/react/ConfigBuilder";
import type { ConfigBuilderHandle, ConfigBuilderProps } from "../../src/react/props";

type Watcher = (entries: object[]) => void;
const watchers = new Map<Element, Watcher>();
let width = 1200;

/** The parts of a browser that jsdom doesn't have. They do as little as the editor can live with. */
export function addMissingBrowserParts(): void {
  class Observer {
    readonly #callback: Watcher;
    readonly #seen = new Set<Element>();
    constructor(callback: Watcher) {
      this.#callback = callback;
    }
    observe(target: Element): void {
      this.#seen.add(target);
      watchers.set(target, this.#callback);
    }
    unobserve(): void {}
    disconnect(): void {
      for (const target of this.#seen) watchers.delete(target);
    }
  }
  const add = (target: object, name: string, value: unknown) =>
    Object.defineProperty(target, name, { value, configurable: true, writable: true });
  add(globalThis, "ResizeObserver", Observer);
  add(globalThis, "IntersectionObserver", Observer);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    get: () => width,
    configurable: true,
  });
  add(Element.prototype, "scrollTo", () => {});
  add(Element.prototype, "scrollBy", () => {});
  add(Element.prototype, "scrollIntoView", () => {});
}

/** Takes the editors off the page after every test. */
export function prepareBuilderTests(): void {
  addMissingBrowserParts();
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.useRealTimers();
    width = 1200;
  });
}

/** Another width for everything on the page, as when the page around the editor makes room. */
export function resize(to: number): void {
  width = to;
  for (const [target, tell] of watchers) tell([{ target, contentRect: { width, height: 800 } }]);
}

/** Puts an editor on the page, the way a page in development does it. */
export function show(props: ConfigBuilderProps = {}, at = 1200) {
  width = at;
  const ref = createRef<ConfigBuilderHandle>();
  const draw = (props: ConfigBuilderProps) => (
    <StrictMode>
      <ConfigBuilder {...props} ref={ref} />
    </StrictMode>
  );
  const { container, rerender } = render(draw(props));
  const find = (selector: string): HTMLElement => {
    const found = container.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`There is no ${selector}.`);
    return found;
  };
  return {
    element: container,
    root: find(".hcb"),
    find,
    editor: () => ref.current!,
    update: (props: ConfigBuilderProps) => rerender(draw(props)),
    /** The control in a row of the round or the server settings. */
    field: (id: string) => find(`[data-field="${id}"] input`) as HTMLInputElement,
    /** A button by the name that screen readers say. */
    button: (name: string | RegExp): HTMLButtonElement => {
      const found = [...container.querySelectorAll("button")].find((button) => {
        const text = (button.getAttribute("aria-label") ?? button.textContent).trim();
        return typeof name === "string" ? text === name : name.test(text);
      });
      if (!found) throw new Error(`There is no button ${name}.`);
      return found;
    },
  };
}

export function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  fireEvent.change(field, { target: { value: text } });
}
