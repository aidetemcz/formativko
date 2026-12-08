import { useCallback, useEffect, useState } from "react";

/** Name of the keyframes `index.css` runs on `input:-webkit-autofill`, so the page learns about autofill. */
export const AUTOFILL_ANIMATION = "tiny-autofill-start";

function isChromium(): boolean {
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => /Chromium/i.test(b.brand));
}

/**
 * Chrome fills saved e-mail and password on load but only *shows* them until
 * the first click or key press, drawn in its own small control font (about
 * 13.33px) that no page style can change. While that preview is on, the field
 * is scaled by 15 / 13.33 so the text has the size it will have after the
 * click, and nothing jumps. Other browsers fill the real value and are left
 * alone.
 */
export function useAutofillPreview() {
  const [previewed, setPreviewed] = useState(false);

  const onAnimationStart = useCallback((e: React.AnimationEvent<HTMLInputElement>) => {
    if (e.animationName === AUTOFILL_ANIMATION && isChromium() && !e.currentTarget.value) setPreviewed(true);
  }, []);

  useEffect(() => {
    if (!previewed) return;
    const done = () => setPreviewed(false);
    window.addEventListener("pointerdown", done, { once: true, capture: true });
    window.addEventListener("keydown", done, { once: true, capture: true });
    return () => {
      window.removeEventListener("pointerdown", done, { capture: true });
      window.removeEventListener("keydown", done, { capture: true });
    };
  }, [previewed]);

  return { previewed, onAnimationStart };
}

/** 15 / 13.33 = 1.125: the box shrinks by that much and is scaled back up, so its size stays and the text reaches 15px. */
export const PREVIEW_SCALE = "origin-top-left scale-[1.125] w-[88.889%] h-[2.6667rem] !mb-[0.3333rem] px-[1.1111rem]";
