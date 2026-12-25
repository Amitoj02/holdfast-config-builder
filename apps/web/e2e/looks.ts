import type { Locator, Page } from "@playwright/test";

/** What sets an element apart from its neighbours: its colors and its lines. */
export function looksOf(element: Locator): Promise<string> {
  return element.evaluate((node) => {
    const { backgroundColor, boxShadow, color, outline } = getComputedStyle(node);
    return [backgroundColor, boxShadow, color, outline].join(" ");
  });
}

/** Every button in sight: how much of its colors is left, and whether something else is in use. */
export function buttonsOf(
  page: Page,
): Promise<{ name: string; opacity: number; isCovered: boolean }[]> {
  return page.locator("button").evaluateAll((buttons) =>
    buttons
      .filter((button) => button.checkVisibility({ visibilityProperty: true }))
      .map((button) => {
        let opacity = 1;
        for (let at: Element | null = button; at; at = at.parentElement) {
          opacity *= Number(getComputedStyle(at).opacity);
        }
        const name = button.ariaLabel ?? button.textContent;
        return { name, opacity, isCovered: button.closest("[inert]") !== null };
      }),
  );
}

/** Everything that can be scrolled sideways. Only the lines of a config may be longer than the room. */
export function sidewaysScrollers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canScroll = (element: Element) =>
      element === document.documentElement ||
      /auto|scroll/.test(getComputedStyle(element).overflowX);
    return [...document.querySelectorAll("*")]
      .filter((element) => element.checkVisibility() && !element.closest("[inert]"))
      .filter((element) => canScroll(element) && element.scrollWidth > element.clientWidth)
      .filter((element) => element.ariaLabel !== "Config text" && element.tagName !== "TEXTAREA")
      .map((e) => `${e.tagName}.${e.className}: ${e.scrollWidth} in ${e.clientWidth}`);
  });
}

/** Text that is hard to read: too small, or with too little contrast to what is behind it. */
export function findWeakText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Color = [red: number, green: number, blue: number, alpha: number];
    const colorOf = (css: string): Color => {
      const [red = 0, green = 0, blue = 0, alpha = 1] = (css.match(/[\d.]+/g) ?? []).map(Number);
      return css === "transparent" ? [0, 0, 0, 0] : [red, green, blue, alpha];
    };
    const over = (top: Color, below: Color): Color => {
      const mix = (at: 0 | 1 | 2) => top[at] * top[3] + below[at] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const light = (color: Color) => {
      const [red, green, blue] = color.map((part) => {
        const share = part / 255;
        return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    };
    const parents = (element: Element) => {
      const all: Element[] = [];
      for (let at: Element | null = element; at; at = at.parentElement) all.push(at);
      return all;
    };
    /** Text on a picture stands on the lightest color of the shade in front of the picture. */
    const behind = (element: Element) => {
      const layers = parents(element).flatMap((parent) => {
        const { backgroundImage, backgroundColor } = getComputedStyle(parent);
        const shades = (backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(colorOf);
        const shade = shades.sort((a, b) => light(b) - light(a)).slice(0, 1);
        return [...shade, colorOf(backgroundColor)].filter((color) => color[3] > 0);
      });
      const end = layers.findIndex((color) => color[3] === 1);
      const visible = end < 0 ? layers : layers.slice(0, end + 1);
      return visible.reduceRight<Color>((below, top) => over(top, below), [255, 255, 255, 1]);
    };
    /** Only for screen readers: cut down to a dot. */
    const isUnseen = (element: Element) =>
      parents(element).some((parent) => {
        const { clipPath, overflow } = getComputedStyle(parent);
        return overflow === "hidden" && (clipPath !== "none" || parent.clientWidth <= 1);
      });

    const found = new Set<string>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const element = texts.currentNode.parentElement!;
      const text = texts.currentNode.textContent!.trim();
      if (!text || !element.checkVisibility({ visibilityProperty: true })) continue;
      if (element.closest("[inert], script, style, :disabled, [aria-disabled=true]")) continue;
      if (isUnseen(element)) continue;
      const style = getComputedStyle(element);
      const size = parseFloat(style.fontSize);
      const opacity = parents(element).reduce(
        (share, parent) => share * Number(getComputedStyle(parent).opacity),
        1,
      );
      const background = behind(element);
      const [red, green, blue, alpha] = colorOf(style.color);
      const front = light(over([red, green, blue, alpha * opacity], background));
      const back = light(background);
      const contrast = (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
      const isBig = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 600);
      const what = `“${text.slice(0, 30)}” (${element.className})`;
      if (contrast < (isBig ? 3 : 4.5)) found.add(`${what}: contrast ${contrast.toFixed(2)}`);
      if (size < 12.9) found.add(`${what}: ${size} px`);
    }
    return [...found];
  });
}
