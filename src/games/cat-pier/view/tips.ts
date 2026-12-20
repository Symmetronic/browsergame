import { loadTips, saveTips } from "#/src/games/cat-pier/view/storage.ts";
import * as Dom from "#/src/kit/dom.ts";

export enum Tip {
  Eyes = "eyes",
  Paws = "paws",
  Solo = "solo",
  Bite = "bite",
  FightEyes = "fight-eyes",
  FightPaws = "fight-paws",
  Sync = "sync",
  Early = "early",
  Shop = "shop",
  Wardrobe = "wardrobe",
}

const TEXT: Readonly<
  Record<Tip, { readonly title: string; readonly body: string }>
> = {
  [Tip.Eyes]: {
    title: "👀 You are the Eyes",
    body: "Hold the phone up like a camera (or drag). Point the ring at jumping fish. Your paws cast where you look.",
  },
  [Tip.Paws]: {
    title: "🐾 You are a Paw",
    body: "Swipe ↑ on your pad at the same moment as the other paw to cast. Count “3, 2, 1, swipe!” out loud.",
  },
  [Tip.Solo]: {
    title: "🐱 You play every role",
    body: "Drag the view to aim, then swipe ↑ on both pads with two thumbs at once. Tracking is automatic for you.",
  },
  [Tip.Bite]: {
    title: "Wait for BITE!",
    body: "Small dips are nibbles. Tap only when the lane shouts BITE – both paws together.",
  },
  [Tip.FightEyes]: {
    title: "Keep it in the circle",
    body: "The fish pulls left and right. Follow it so the ring stays green, or the line strains.",
  },
  [Tip.FightPaws]: {
    title: "Tap the beat",
    body: "Tap when a paw note reaches the line. Missed notes strain the line, hits reel the fish in.",
  },
  [Tip.Sync]: {
    title: "Together is everything",
    body: "Your swipes were too far apart. Say “now!” and swipe on the word.",
  },
  [Tip.Early]: {
    title: "Patience",
    body: "Tapping during nibbles scares the fish. Wait for the big BITE.",
  },
  [Tip.Shop]: {
    title: "The shop",
    body: "Spend your team's yarn on gear for the next round. Your score stays – only caught fish count.",
  },
  [Tip.Wardrobe]: {
    title: "Your wardrobe",
    body: "You earn your team's catch as personal yarn. Cosmetics stay on this phone forever.",
  },
};

export class Tips {
  public readonly element: HTMLElement;
  private readonly dismissed = loadTips();
  private current: Tip | null = null;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;

  public constructor() {
    this.title = Dom.element("b");
    this.body = Dom.element("p");
    this.element = Dom.element(
      "aside",
      { className: "tip hidden", attributes: { role: "status" } },
      [
        Dom.element("div", {}, [this.title, this.body]),
        Dom.element("button", {
          className: "tip-close",
          text: "✕",
          attributes: { type: "button", "aria-label": "Dismiss tip" },
          on: {
            click: () => {
              this.dismiss();
            },
          },
        }),
      ],
    );
  }

  public show(tip: Tip): void {
    if (this.dismissed.has(tip) || this.current !== null) {
      return;
    }
    this.current = tip;
    this.title.textContent = TEXT[tip].title;
    this.body.textContent = TEXT[tip].body;
    this.element.classList.remove("hidden");
  }

  public hide(tip: Tip): void {
    if (this.current === tip) {
      this.current = null;
      this.element.classList.add("hidden");
    }
  }

  private dismiss(): void {
    if (this.current !== null) {
      this.dismissed.add(this.current);
      saveTips(this.dismissed);
    }
    this.current = null;
    this.element.classList.add("hidden");
  }
}
