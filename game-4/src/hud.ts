import type { Sound } from "./audio";
import { Input } from "./input";

// On-screen bits over the 3D view: the touch action button (bottom right), a
// controls hint (top left), and the money earned from shipped boxes (top right)
// with a music on/off button under it (M on a keyboard). Right-side buttons are DOM elements
// that catch their own touches, so touches on them never turn the camera.
//
// More buttons can go in `#hud` later the same way: give them the "button"
// class and call input.setActionSource (or a new signal) from their events.

export class Hud {
  private action: HTMLDivElement;
  private hint: HTMLDivElement;
  private label = "";
  private money: HTMLDivElement;
  private cash: HTMLDivElement;
  private shipped: HTMLDivElement;
  private shown = { money: -1, boxes: -1 };
  private musicButton: HTMLDivElement;

  constructor(
    private root: HTMLElement,
    private input: Input,
    private sound: Sound
  ) {
    this.action = document.createElement("div");
    this.action.className = "button";
    Object.assign(this.action.style, {
      position: "absolute",
      right: "calc(28px + env(safe-area-inset-right, 0px))",
      bottom: "28px",
      width: "120px",
      height: "120px",
      borderRadius: "50%",
      background: "radial-gradient(circle at 40% 35%, #ffe082, #ffb300 70%)",
      border: "5px solid #1a1208",
      boxShadow: "0 6px 0 #1a1208",
      color: "#1a1208",
      font: '900 22px "Trebuchet MS", "Arial Black", sans-serif',
      display: "none",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      boxSizing: "border-box",
    } satisfies Partial<CSSStyleDeclaration>);
    const press = (held: boolean) => (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      input.setActionSource("hud-action", held);
      if (held) {
        try {
          this.action.setPointerCapture(e.pointerId);
        } catch {
          // Pointer already gone; the press still counts.
        }
      }
      this.action.style.transform = held ? "translateY(5px)" : "";
      this.action.style.boxShadow = held ? "0 1px 0 #1a1208" : "0 6px 0 #1a1208";
    };
    this.action.addEventListener("pointerdown", press(true));
    this.action.addEventListener("pointerup", press(false));
    this.action.addEventListener("pointercancel", press(false));
    root.appendChild(this.action);

    this.hint = document.createElement("div");
    Object.assign(this.hint.style, {
      position: "absolute",
      left: "16px",
      top: "calc(12px + env(safe-area-inset-top, 0px))",
      padding: "8px 12px",
      borderRadius: "10px",
      background: "rgba(26,18,8,0.65)",
      color: "#fff8e1",
      font: '700 14px "Trebuchet MS", sans-serif',
      lineHeight: "1.5",
    } satisfies Partial<CSSStyleDeclaration>);
    root.appendChild(this.hint);

    // Money: a chunky yellow tag, with how many boxes have gone out under it.
    const tag = document.createElement("div");
    Object.assign(tag.style, {
      position: "absolute",
      right: "calc(16px + env(safe-area-inset-right, 0px))",
      top: "calc(12px + env(safe-area-inset-top, 0px))",
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
    } satisfies Partial<CSSStyleDeclaration>);
    this.money = document.createElement("div");
    Object.assign(this.money.style, {
      padding: "4px 16px",
      borderRadius: "14px",
      background: "linear-gradient(#ffe082, #ffb300)",
      border: "4px solid #1a1208",
      boxShadow: "0 4px 0 #1a1208",
      color: "#1a1208",
      font: '900 34px "Trebuchet MS", "Arial Black", sans-serif',
      minWidth: "90px",
      textAlign: "center",
    } satisfies Partial<CSSStyleDeclaration>);
    this.shipped = document.createElement("div");
    Object.assign(this.shipped.style, {
      marginTop: "8px",
      padding: "2px 10px",
      borderRadius: "8px",
      background: "rgba(26,18,8,0.65)",
      color: "#fff8e1",
      font: '700 14px "Trebuchet MS", sans-serif',
    } satisfies Partial<CSSStyleDeclaration>);
    // "+$10" that floats up from the tag when a box ships.
    this.cash = document.createElement("div");
    Object.assign(this.cash.style, {
      position: "absolute",
      right: "calc(100% + 12px)",
      top: "10px",
      whiteSpace: "nowrap",
      color: "#7cff6b",
      font: '900 30px "Trebuchet MS", "Arial Black", sans-serif',
      webkitTextStroke: "2px #1a1208",
      opacity: "0",
      pointerEvents: "none",
    } satisfies Partial<CSSStyleDeclaration>);
    // Music on/off: a round button under the money.
    this.musicButton = document.createElement("div");
    this.musicButton.className = "button";
    Object.assign(this.musicButton.style, {
      marginTop: "10px",
      width: "48px",
      height: "48px",
      borderRadius: "50%",
      border: "4px solid #1a1208",
      boxShadow: "0 4px 0 #1a1208",
      color: "#1a1208",
      font: '900 26px "Trebuchet MS", "Arial Black", sans-serif',
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxSizing: "border-box",
      position: "relative",
    } satisfies Partial<CSSStyleDeclaration>);
    this.musicButton.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sound.toggleMusic();
      this.showMusic();
    });
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyM" && !e.repeat) {
        this.sound.toggleMusic();
        this.showMusic();
      }
    });
    tag.append(this.money, this.shipped, this.musicButton, this.cash);
    root.appendChild(tag);
    this.setMoney(0, 0);
    this.showMusic();
  }

  /** ♪ on a green button when the music's on; crossed out on grey when it's off. */
  private showMusic(): void {
    const on = this.sound.musicOn;
    this.musicButton.style.background = on ? "radial-gradient(circle at 40% 35%, #a5d6a7, #43a047 70%)" : "#9e9e9e";
    this.musicButton.innerHTML = on
      ? "♪"
      : '♪<span style="position:absolute;width:34px;height:4px;background:#c62828;transform:rotate(-45deg);border-radius:2px"></span>';
    this.musicButton.title = on ? "Music on (M)" : "Music off (M)";
  }

  /** Show the money earned and boxes shipped. Only touches the page when they change. */
  setMoney(money: number, boxes: number): void {
    if (money !== this.shown.money) this.money.textContent = "$" + money.toLocaleString("en-US");
    if (boxes !== this.shown.boxes) this.shipped.textContent = boxes === 1 ? "1 box shipped" : `${boxes} boxes shipped`;
    this.shown = { money, boxes };
  }

  /** Celebrate a box going out: the tag bounces and "+$n" floats up. */
  earned(amount: number): void {
    this.money.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.25) rotate(-4deg)" }, { transform: "scale(1)" }],
      { duration: 350, easing: "ease-out" }
    );
    this.cash.textContent = `+$${amount}`;
    this.cash.animate(
      [
        { opacity: 1, transform: "translateY(24px) scale(0.8)" },
        { opacity: 1, transform: "translateY(0) scale(1.1)", offset: 0.5 },
        { opacity: 0, transform: "translateY(-8px) scale(1)" },
      ],
      { duration: 1100, easing: "ease-out" }
    );
  }

  /** Call each frame with what the action button does right now. */
  update(actionLabel: string): void {
    const touch = this.input.touchSeen;
    this.action.style.display = touch ? "flex" : "none";
    if (actionLabel !== this.label) {
      this.label = actionLabel;
      this.action.textContent = actionLabel;
    }
    const hint = touch
      ? "Left thumb: walk · Drag: look · Button: " + actionLabel.toLowerCase()
      : this.input.locked
        ? `WASD: walk · Mouse: look · Click / E: ${actionLabel.toLowerCase()} · M: music · Esc: free mouse`
        : this.input.dragLook
          ? `WASD: walk · Drag: look · E: ${actionLabel.toLowerCase()}`
          : "Click to grab the mouse · WASD: walk";
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
  }
}
