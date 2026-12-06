// the margin, the bar flicker fix and the animated text
import { setTimeout as sleep } from "node:timers/promises";

// a new line or clack jumping back to the line start
const LINE_START = /\n|\x1b\[1?G|\x1b\[999D/g;
// only cursor moves up or to the line start and erase with no text
const ONLY_MOVE_OR_ERASE = /^(\x1b\[\d*[AGJ])+$/;
// clack draws each bar frame as jump then erase then the new bar in 3 writes
// and the terminal can show the erased line between them which is the flicker
let heldWrite = "";
// set by startMargin when the launcher starts
let margin = "";
let printOnScreen;

function printWithMargin(text, encoding, callback) {
  const textWithMargin = String(text).replaceAll(
    LINE_START,
    (lineStart) => lineStart + margin,
  );
  // held so it goes out together with the text that comes right after it
  if (ONLY_MOVE_OR_ERASE.test(String(text))) {
    heldWrite += textWithMargin;
    return true;
  }
  const output = heldWrite + textWithMargin;
  heldWrite = "";
  return printOnScreen(output, encoding, callback);
}

async function showAnimatedText(text, time) {
  if (time === 0) return console.log(text);

  const { default: chalkAnimation } = await import("chalk-animation");
  const animation = chalkAnimation.rainbow(text);
  await sleep(time);
  animation.stop();
}

// the real write is kept so printWithMargin can still print after adding the margin
function startMargin(marginLeft) {
  margin = " ".repeat(marginLeft);
  printOnScreen = process.stdout.write.bind(process.stdout);
  process.stdout.write = printWithMargin;
}

export {
  LINE_START,
  ONLY_MOVE_OR_ERASE,
  heldWrite,
  margin,
  printOnScreen,
  printWithMargin,
  showAnimatedText,
  startMargin,
};
