// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  Button,
  cx,
  Dialog,
  Flag,
  IconButton,
  MapPicture,
  Menu,
  Message,
  SearchField,
  Select,
  Slide,
  Stepper,
  Switch,
  Tooltip,
} from "../../src/react/ui";
import { addMissingBrowserParts, resize } from "./show-builder";

/** The editor around the parts. Lists and menus are drawn in its layer. */
function Editor({ children, dialog }: { children: ReactNode; dialog?: ReactNode }) {
  return (
    <section className="hcb" tabIndex={-1} aria-label="Editor">
      <div inert={Boolean(dialog)}>{children}</div>
      {dialog}
      <div className={cx("layer")}>
        <Tooltip />
      </div>
    </section>
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (key: string, more = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...more });
const focused = () => document.activeElement;
const wait = (time: number) => act(() => vi.advanceTimersByTime(time));
/** A mouse click, which a browser counts, unlike one from the keyboard. */
const click = (element: HTMLElement) => {
  fireEvent.pointerDown(element, { button: 0 });
  fireEvent.pointerUp(element);
  fireEvent.click(element, { detail: 1 });
};

addMissingBrowserParts();
// Chrome gives a promise back.
const scrollIntoView = vi.fn(() => Promise.resolve());
beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has none.
  Element.prototype.scrollIntoView = scrollIntoView.mockClear() as () => void;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cx", () => {
  it("puts the prefix on every name once", () => {
    expect(cx("row", false, undefined, "on hot", "hcb-pic")).toBe("hcb-row hcb-on hcb-hot hcb-pic");
  });
});

describe("SearchField", () => {
  it("can be emptied in every browser, and goes on with the focus in it", () => {
    function Search() {
      const [value, setValue] = useState("");
      return <SearchField label="Search maps" value={value} onChange={setValue} />;
    }
    render(<Search />);
    const box = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search maps" });
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.change(box, { target: { value: "fort" } });
    fireEvent.click(button("Clear search"));
    expect(box.value).toBe("");
    expect(focused()).toBe(box);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Stepper", () => {
  const onChange = vi.fn();
  type Options = Partial<Parameters<typeof Stepper>[0]>;
  function Time({ start, ...more }: Options & { start: number }) {
    const [value, setValue] = useState(start);
    return (
      <Stepper
        label="Round time"
        value={value}
        onChange={(next, isQuick) => {
          onChange(next, isQuick);
          setValue(next);
        }}
        unit="minutes"
        {...more}
      />
    );
  }
  const input = () => screen.getByRole<HTMLInputElement>("textbox");
  const less = () => button("Less round time");
  const more = () => button("More round time");

  beforeEach(() => onChange.mockClear());

  it("keeps a typed number above the limit, and minus leads back to the limit", () => {
    render(<Time start={3} max={5} isBad describedBy="why" />);
    fireEvent.change(input(), { target: { value: "9" } });
    expect(input().value).toBe("9");
    expect(onChange).toHaveBeenLastCalledWith(9, true);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().getAttribute("aria-describedby")).toBe("why");

    click(more());
    expect(input().value).toBe("9");
    click(less());
    expect(input().value).toBe("5");
  });

  it("stops at both limits without losing the focus", () => {
    render(<Time start={4} min={3} max={5} />);
    more().focus();
    click(more());
    click(more());
    expect(input().value).toBe("5");
    expect(more().getAttribute("aria-disabled")).toBe("true");
    expect(focused()).toBe(more());
    for (let i = 0; i < 4; i++) click(less());
    expect(input().value).toBe("3");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("goes to the next multiple of the step", () => {
    render(<Time start={22} step={5} />);
    click(more());
    expect(input().value).toBe("25");
    fireEvent.change(input(), { target: { value: "22" } });
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(input().value).toBe("20");
  });

  it("counts every one of several fast clicks", () => {
    render(<Time start={1} />);
    for (let i = 0; i < 12; i++) click(more());
    expect(input().value).toBe("13");
  });

  it("keeps going while it is held, and the end of it is not one more step", () => {
    render(<Time start={1} max={6} />);
    fireEvent.pointerDown(more(), { button: 0 });
    for (const time of [420, 70, 70]) wait(time);
    expect(input().value).toBe("4");
    fireEvent.pointerUp(more());
    fireEvent.click(more(), { detail: 1 });
    wait(2_000);
    expect(input().value).toBe("4");

    fireEvent.pointerDown(more(), { button: 0 });
    for (const time of [420, 70, 70, 70, 70]) wait(time);
    expect(input().value).toBe("6");
  });

  it("stops when a step opens a question, because the button is covered then", () => {
    const { container } = render(<Time start={1} />);
    fireEvent.pointerDown(more(), { button: 0 });
    wait(420);
    container.toggleAttribute("inert", true);
    wait(5_000);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("lets the box be empty for a moment and never reports what is too low", () => {
    render(<Time start={20} min={10} />);
    fireEvent.change(input(), { target: { value: "" } });
    fireEvent.change(input(), { target: { value: "3" } });
    expect(input().value).toBe("3");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input());
    expect(input().value).toBe("20");
  });

  it("waits for the whole number when every change asks a question", () => {
    render(<Time start={15} isWaiting />);
    for (const text of ["2", "25"]) fireEvent.change(input(), { target: { value: text } });
    expect(input().value).toBe("25");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input());
    expect(onChange.mock.calls).toEqual([[25, false]]);

    fireEvent.change(input(), { target: { value: "31" } });
    fireEvent.keyDown(input(), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(32, true);
  });

  it("shows the number that an undo brings back", () => {
    const show = (value: number) => (
      <Stepper label="Round time" value={value} onChange={onChange} />
    );
    const { rerender } = render(show(20));
    fireEvent.change(input(), { target: { value: "25" } });
    rerender(show(25));
    rerender(show(20));
    expect(input().value).toBe("20");
  });

  it("selects the number on Enter and keeps the focus, which the keys of the editor need", () => {
    render(<Time start={20} min={10} />);
    input().focus();
    fireEvent.change(input(), { target: { value: "" } });
    press("Enter");
    expect(focused()).toBe(input());
    expect(input().value).toBe("20");
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, 2]);
  });

  it("remembers the number while it has no limit", () => {
    render(<Time start={35} none={{ value: -1, name: "No time limit", back: 20 }} />);
    click(button("No time limit"));
    expect(onChange).toHaveBeenLastCalledWith(-1, false);
    expect(screen.queryByRole("textbox")).toBeNull();
    click(button("No time limit"));
    expect(input().value).toBe("35");
  });
});

describe("Select", () => {
  const options = [
    { value: "AB", name: "Army Battlefield" },
    { value: "AC", name: "Army Conquest", about: "Hold the points" },
    { heading: "Not for this map" },
    { value: "MA", name: "Melee Arena", off: "Needs an arena" },
    { value: "NB", name: "Naval Battle" },
  ];
  const onChange = vi.fn();
  const open = (more: { hasSearch?: boolean; value?: string } = {}) => {
    onChange.mockClear();
    render(
      <Editor>
        <Select label="Mode" value="AB" options={options} onChange={onChange} {...more} />
      </Editor>,
    );
    button(/^Mode/).focus();
    click(button(/^Mode/));
  };
  const list = () => screen.queryByRole("listbox", { name: "Mode" });

  it("says its name and its choice, also for a value that isn't in the list", () => {
    open({ value: "Mystery" });
    expect(button("Mode: not set").textContent).toBe("Not set");
  });

  it("starts at the choice and skips what can't be chosen", () => {
    open();
    expect(focused()?.textContent).toBe("Army Battlefield");
    const visited = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"].map((key) => {
      press(key);
      return focused()?.textContent;
    });
    expect(visited).toEqual([
      "Army ConquestHold the points",
      "Naval Battle",
      "Army Battlefield",
      "Naval Battle",
    ]);
  });

  it("finds a name that is typed, with the space in it", () => {
    open();
    for (const key of "army c") press(key);
    expect(focused()?.textContent).toContain("Army Conquest");
    expect(onChange).not.toHaveBeenCalled();
    press("Enter");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("AC");
    expect(list()).toBeNull();
    expect(focused()).toBe(button(/^Mode/));
  });

  it("says why an option can't be chosen and doesn't choose it", () => {
    open();
    const option = screen.getByRole("option", { name: /Melee Arena/ });
    expect(option.textContent).toContain("Needs an arena");
    expect(option.getAttribute("aria-disabled")).toBe("true");
    click(option);
    expect(onChange).not.toHaveBeenCalled();
    expect(list()).not.toBeNull();
  });

  it("filters by what is searched for and chooses the first match with Enter", () => {
    open({ hasSearch: true });
    expect(focused()).toBe(screen.getByRole("textbox", { name: "Search mode" }));
    fireEvent.change(focused()!, { target: { value: "naval" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    press("Enter");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("NB");
  });

  it("closes without a choice when someone presses Escape or points somewhere else", () => {
    open();
    press("Escape");
    expect(list()).toBeNull();
    expect(focused()).toBe(button(/^Mode/));
    click(button(/^Mode/));
    fireEvent.pointerDown(document.body);
    expect(list()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Menu", () => {
  const onPick = vi.fn();
  const open = () => {
    onPick.mockClear();
    render(
      <Editor>
        <Menu
          label="More for this round"
          items={[
            { name: "Duplicate", onPick },
            false,
            { name: "Move up", isOff: true, onPick },
            { name: "Remove", onPick: () => onPick(document.activeElement) },
          ]}
        />
      </Editor>,
    );
    click(button("More for this round"));
  };

  it("brings its button into sight, because a key opens it from anywhere", () => {
    open();
    expect(scrollIntoView.mock.contexts).toEqual([button("More for this round")]);
  });

  it("moves with the arrow keys, Home and End, past what is off", () => {
    open();
    const visited = [focused()?.textContent];
    for (const key of ["ArrowDown", "ArrowDown", "End", "Home", "ArrowUp"]) {
      press(key);
      visited.push(focused()?.textContent);
    }
    expect(visited).toEqual(["Duplicate", "Remove", "Duplicate", "Remove", "Duplicate", "Remove"]);
  });

  it("gives the focus back before the action, which may open a dialog", () => {
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(button("More for this round"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes with Escape and with Tab, and the focus is on its button", () => {
    open();
    for (const key of ["Escape", "Tab"]) {
      press(key);
      expect(screen.queryByRole("menu")).toBeNull();
      expect(focused()).toBe(button("More for this round"));
      click(button("More for this round"));
    }
  });
});

describe("Dialog", () => {
  function Page() {
    const [open, setOpen] = useState<string>();
    const close = () => setOpen(undefined);
    const dialog = open && (
      <Dialog
        key={open}
        title={open}
        subtitle="Choose one."
        onClose={close}
        footer={<Button onClick={() => setOpen("Second")}>Next</Button>}
      >
        <input aria-label="Name" />
        <Select
          label="Mode"
          value="AB"
          options={[{ value: "AB", name: "Army Battlefield" }]}
          onChange={() => {}}
        />
      </Dialog>
    );
    return (
      <Editor dialog={dialog}>
        <Button onClick={() => setOpen("First")}>Open</Button>
      </Editor>
    );
  }
  const open = () => {
    render(<Page />);
    button("Open").focus();
    click(button("Open"));
  };

  it("has its title as its name and takes the focus", () => {
    open();
    const dialog = screen.getByRole("dialog", { name: "First" });
    expect(dialog.getAttribute("aria-describedby")).toBe(screen.getByText("Choose one.").id);
    expect(focused()).toBe(screen.getByRole("textbox"));
  });

  it("keeps the Tab key inside", () => {
    open();
    button("Next").focus();
    press("Tab");
    expect(focused()).toBe(button("Close"));
    press("Tab", { shiftKey: true });
    expect(focused()).toBe(button("Next"));
  });

  it("gives the focus back, also when another dialog took its place", () => {
    open();
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(focused()).toBe(button("Open"));

    click(button("Open"));
    click(button("Next"));
    expect(screen.getByRole("dialog", { name: "Second" })).toBeTruthy();
    press("Escape");
    expect(focused()).toBe(button("Open"));
  });

  it("stays open when Escape closes a list in it", () => {
    open();
    click(button(/^Mode/));
    press("Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("is a stop itself while it has to scroll and has none in it", () => {
    let room = 500;
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => room);
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
    const show = (content: ReactNode) => (
      <Dialog title="old.txt" onClose={() => {}}>
        {content}
      </Dialog>
    );
    // A browser measures a box as soon as somebody wants to know its size.
    const measure = () => act(() => resize(1200));
    const { rerender } = render(show("A long text"));
    measure();
    const text = screen.getByRole("region", { name: "old.txt" });
    expect(text.tabIndex).toBe(0);
    press("Tab", { shiftKey: true });
    expect(focused()).toBe(text);

    rerender(show(<button type="button">Add the file</button>));
    measure();
    expect(screen.queryByRole("region")).toBeNull();
    expect(text.tabIndex).toBe(-1);
    rerender(show("A long text"));
    measure();
    expect(text.tabIndex).toBe(0);
    room = 900;
    measure();
    expect(text.tabIndex).toBe(-1);
  });

  it("closes when someone points next to it, but not inside", () => {
    open();
    const dialog = screen.getByRole("dialog");
    fireEvent.pointerDown(dialog);
    expect(screen.queryByRole("dialog")).toBe(dialog);
    fireEvent.pointerDown(dialog.parentElement!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Message", () => {
  const onUndo = vi.fn();
  const onClose = vi.fn();
  beforeEach(() => {
    onUndo.mockClear();
    onClose.mockClear();
    render(
      <Message onUndo={onUndo} onClose={onClose}>
        Removed Highlands
      </Message>,
    );
  });

  it("leaves by itself, but not while someone is about to press Undo", () => {
    const message = screen.getByText("Removed Highlands").parentElement!;
    fireEvent.pointerEnter(message);
    wait(20_000);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerLeave(message);
    wait(6_000);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("doesn't stay longer when it was hidden at first", () => {
    cleanup();
    const show = (isHidden: boolean) => (
      <Message isHidden={isHidden} onClose={onClose}>
        Draft saved.
      </Message>
    );
    const { rerender } = render(show(true));
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    wait(5_000);
    rerender(show(false));
    expect(button("Dismiss")).toBeTruthy();
    wait(1_000);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes after Undo", () => {
    click(button("Undo"));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Tooltip", () => {
  const tip = () => screen.queryByRole("tooltip");
  beforeEach(() => {
    render(
      <Editor>
        <IconButton icon="undo" label="Undo" />
        <Button tip="Changes every round">Copy</Button>
        <Button tip="Open .txt">Open .txt</Button>
      </Editor>,
    );
  });

  it.each(["Undo", "Open .txt"])(
    "waits for the pointer to rest and doesn't repeat %s to screen readers",
    (name) => {
      fireEvent.pointerOver(button(name));
      expect(tip()).toBeNull();
      wait(500);
      expect(tip()?.textContent).toBe(name);
      expect(button(name).hasAttribute("aria-describedby")).toBe(false);
      fireEvent.pointerDown(button(name));
      expect(tip()).toBeNull();
    },
  );

  it("describes a button when it says more than its name", () => {
    fireEvent.pointerOver(button("Copy"));
    wait(500);
    expect(button("Copy").getAttribute("aria-describedby")).toBe(tip()?.id);
    fireEvent.keyDown(button("Copy"), { key: "Escape" });
    expect(tip()).toBeNull();
    expect(button("Copy").hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("MapPicture", () => {
  it("shows a plain panel without a picture and when one can't be loaded", () => {
    const { container, rerender } = render(<MapPicture image={undefined} />);
    const picture = () => container.querySelector("img");
    expect(picture()).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();

    rerender(<MapPicture image="/maps/a.jpg" />);
    expect(picture()?.getAttribute("loading")).toBe("lazy");
    fireEvent.error(picture()!);
    expect(picture()).toBeNull();

    rerender(<MapPicture image="/maps/b.jpg" />);
    expect(picture()?.getAttribute("src")).toBe("/maps/b.jpg");
  });
});

describe("Flag", () => {
  it("has a drawing for a side that nobody knows, whatever its name is", () => {
    const drawing = (side: string) => render(<Flag side={side} />).container.innerHTML;
    expect(drawing("Atlantis")).toContain("<rect");
    expect(drawing("constructor")).toBe(drawing("Atlantis"));
    expect(drawing("French")).not.toBe(drawing("Atlantis"));
  });
});

describe("Switch", () => {
  it("says its name and whether it is on", () => {
    const onChange = vi.fn();
    render(<Switch label="Friendly fire" isOn onChange={onChange} />);
    const friendlyFire = screen.getByRole("switch", { name: "Friendly fire" });
    expect(friendlyFire.getAttribute("aria-checked")).toBe("true");
    click(friendlyFire);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe("Slide", () => {
  const animate = vi.fn();
  function List({ ids, of }: { ids: readonly string[]; of?: string }) {
    const list = useRef<HTMLUListElement>(null);
    return (
      <Slide within={list} order={ids.join()} of={of}>
        <ul ref={list}>
          {ids.map((id) => (
            <li key={id} data-flip={id} data-flip-in="">
              {id}
            </li>
          ))}
        </ul>
      </Slide>
    );
  }
  beforeEach(() => {
    animate.mockClear();
    // jsdom has no layout, so each entry is 50 high and as far down as its place in the list.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const index = [...(this.parentElement?.children ?? [])].indexOf(this);
      return new DOMRect(0, index * 50 + (this.style.transform ? 10 : 0), 100, 50);
    });
    HTMLElement.prototype.animate = function (this: HTMLElement, frames) {
      animate(this.textContent, (frames as Keyframe[])[0]);
      return {} as Animation;
    };
  });
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  });

  it("stays still when the entries belong to something else", () => {
    const { rerender } = render(<List ids={["a", "b"]} of="friday" />);
    rerender(<List ids={["b", "new"]} of="saturday" />);
    expect(animate).not.toHaveBeenCalled();
    rerender(<List ids={["new", "b"]} of="saturday" />);
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it("starts each entry where it was, and a dragged one where it was left", () => {
    const { rerender } = render(<List ids={["a", "b"]} />);
    screen.getByText("a").style.transform = "translateY(10px)";
    rerender(<List ids={["b", "a", "new"]} />);
    expect(animate.mock.calls).toEqual([
      ["b", { transform: "translate(0px, 50px)" }],
      ["a", { transform: "translate(0px, -40px)" }],
      ["new", { opacity: 0, transform: "translateY(-14px)" }],
    ]);
    expect(screen.getByText("a").style.transform).toBe("");
  });

  it("does nothing when the order stays, or for someone who wants less motion", () => {
    const { rerender } = render(<List ids={["a", "b"]} />);
    rerender(<List ids={["a", "b"]} />);
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    rerender(<List ids={["b", "a"]} />);
    expect(animate).not.toHaveBeenCalled();
  });
});
