// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import { mountConfigBuilder, type MountedConfigBuilder } from "../../src/react/mount";
import type { ConfigBuilderProps } from "../../src/react/props";
import { prepareBuilderTests, type } from "./show-builder";

const FRIDAY: ConfigFiles = {
  entry: "friday.txt",
  files: [
    {
      name: "friday.txt",
      text: "!map_rotation start\nmap_name SpanishFarm\ngame_mode ArmyBattlefield\nround_time_minutes 20\n!map_rotation end\n",
    },
  ],
};

prepareBuilderTests();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

function place(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}
/** Mounting draws at once, so there is nothing to wait for. */
function mount(element: HTMLElement, props: ConfigBuilderProps): MountedConfigBuilder {
  let editor: MountedConfigBuilder;
  act(() => {
    editor = mountConfigBuilder(element, props);
  });
  return editor!;
}
const minutesIn = (element: HTMLElement) =>
  element.querySelector<HTMLInputElement>('[data-field="round_time_minutes"] input')!;

describe("mountConfigBuilder", () => {
  it("is ready at once, for pages without React", () => {
    const element = place();
    const editor = mount(element, { files: FRIDAY });
    expect(element.querySelector(".hcb")).not.toBeNull();
    expect(editor.getFiles()).toBe(FRIDAY);
    expect(editor.getBaseline()).toBe(FRIDAY);
    act(() => editor.unmount());
    expect(element.children).toHaveLength(0);
  });

  it("changes some settings and keeps the others, together with all edits", () => {
    const element = place();
    const onChange = vi.fn();
    const editor = mount(element, { files: FRIDAY, onChange });
    type(minutesIn(element), "25");
    act(() => editor.update({ finish: "save", brand: "My tools" }));
    expect(element.textContent).toContain("My tools");
    expect(editor.isDirty()).toBe(true);

    onChange.mockClear();
    act(() => editor.undo());
    expect(onChange).toHaveBeenCalledOnce();
    act(() => editor.unmount());
  });

  it("uses the newest handler of the page", async () => {
    const element = place();
    const [older, newer] = [vi.fn(), vi.fn().mockResolvedValue({ savedAt: new Date() })];
    const editor = mount(element, { files: FRIDAY, finish: "save", onSave: older });
    act(() => editor.update({ onSave: newer }));
    expect(await act(() => editor.save())).toBe(true);
    expect(older).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledExactlyOnceWith(FRIDAY);
    act(() => editor.unmount());
  });

  it("can't be used after it was removed, and has nothing unsaved then", () => {
    const element = place();
    const editor = mount(element, { files: FRIDAY });
    type(minutesIn(element), "25");
    act(() => editor.unmount());
    expect(editor.isDirty()).toBe(false);
    expect(() => editor.getFiles()).toThrow("The editor was removed from the page.");
  });

  it("has ids that no other React on the page makes", () => {
    const element = place();
    const editor = mount(element, { files: FRIDAY });
    const ids = [...element.querySelectorAll("[id]")].map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !id.includes("hcb-"))).toEqual([]);
    act(() => editor.unmount());
  });

  it("puts two editors on one page that know nothing of each other", () => {
    const [one, two] = [place(), place()];
    const first = mount(one, { files: FRIDAY });
    const second = mount(two, { files: FRIDAY });
    type(minutesIn(one), "25");
    expect(first.isDirty()).toBe(true);
    expect(second.isDirty()).toBe(false);
    act(() => first.unmount());
    expect(second.getFiles()).toBe(FRIDAY);
    act(() => second.unmount());
  });
});
