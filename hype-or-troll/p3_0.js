var ARABIC_DIGITS = ["\u0660", "\u0661", "\u0662", "\u0663", "\u0664", "\u0665", "\u0666", "\u0667", "\u0668", "\u0669"];
;
function toArabicNum(n) {
    const rounded = Math.round(n);
    return String(rounded).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);
  }
;
var FAN_NAMES = [
    "\u0623\u0628\u0648 \u0645\u0643\u0629 \u0627\u0644\u0643\u0631\u0648\u064A",
    "\u0643\u0631\u064A\u0645 \u0645\u0646 \u0627\u0644\u0645\u0639\u0627\u062F\u064A",
    "\u0633\u0627\u0631\u0629 \u0639\u0627\u0634\u0642\u0629 \u0627\u0644\u0643\u0648\u0631\u0629",
    "\u062D\u0645\u0648 \u0627\u0644\u0633\u0631\u064A\u0639",
    "\u0645\u062D\u0645\u0648\u062F \u0627\u0644\u062C\u0648\u0643\u0631",
    "\u0646\u062F\u0649 \u0627\u0644\u0628\u062B",
    "\u0628\u0627\u0633\u0645 \u0627\u0644\u0645\u0627\u064A\u0633\u062A\u0631\u0648",
    "\u0637\u0627\u0631\u0642 \u0627\u0644\u0643\u0648\u0645\u064A\u062F\u064A\u0627\u0646",
    "\u064A\u0627\u0633\u0645\u064A\u0646 \u0643\u0648\u0631\u0629",
    "\u0639\u0645\u0631 \u0627\u0644\u0633\u0627\u062D\u0631",
    "\u062F\u064A\u0646\u0627 \u0627\u0644\u0641\u0627\u0646",
    "\u0634\u0631\u064A\u0641 \u0627\u0644\u0642\u0647\u0648\u0629",
    "\u0625\u0633\u0644\u0627\u0645 \u0627\u0644\u062A\u0643\u062A\u064A\u0643\u064A",
    "\u0645\u0631\u0648\u0629 \u0646\u062C\u0645\u0629 \u0627\u0644\u0634\u0627\u062A",
    "\u0623\u062D\u0645\u062F \u0625\u0633\u0643\u0646\u062F\u0631\u064A\u0629",
    "\u0632\u064A\u0627\u062F \u0627\u0644\u0645\u062F\u0631\u062C\u0627\u062A",
    "\u0647\u0646\u0627 \u0627\u0644\u0643\u0631\u0648\u064A\u0629",
    "\u0645\u0635\u0637\u0641\u0649 \u0627\u0644\u0635\u0627\u0631\u0648\u062E",
    "\u062A\u0627\u0645\u0631 \u0627\u0644\u062D\u0631\u064A\u0641",
    "\u0646\u0648\u0631 \u0627\u0644\u0645\u0644\u0627\u0639\u0628"
  ];
;
var AVATAR_COLORS = [
    "#f8c630",
    "#26d97f",
    "#38b6ff",
    "#ff8a65",
    "#b388ff",
    "#ff6b9d",
    "#4dd0e1",
    "#ffd54f"
  ];
;
var MESSAGE_POOLS = {
    HYPE: [
      "\u064A\u0627 \u0639\u0645 \u0645\u062D\u0645\u062F \u0627\u0646\u062A \u0639\u0627\u0644\u0645\u064A \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629! \u{1F525}",
      "\u0623\u062D\u0644\u0649 \u0628\u062B \u0641\u064A \u0627\u0644\u062F\u0646\u064A\u0627 \u0643\u0644\u0647\u0627 \u064A\u0627 \u0643\u0627\u0628\u062A\u0646!",
      "\u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u062F\u0647 \u062C\u0627\u0645\u062F \u062C\u062F\u0627 \u0628\u062C\u062F \u{1F44F}",
      "\u0645\u0633\u062A\u0646\u064A\u064A\u0646 \u0627\u0644\u0628\u062B \u062F\u0647 \u0645\u0646 \u0627\u0644\u0635\u0628\u062D \u064A\u0627 \u0628\u0637\u0644!",
      "\u0643\u0627\u0628\u062A\u0646 \u0645\u062D\u0645\u062F \u0641\u0627\u0647\u0645 \u0643\u0648\u0631\u0629 \u0635\u062D \u0648\u0627\u0644\u0643\u0644 \u064A\u0634\u0647\u062F",
      "\u062A\u062D\u064A\u0629 \u0645\u0646 \u0625\u0633\u0643\u0646\u062F\u0631\u064A\u0629 \u0644\u0623\u062D\u0644\u0649 \u0645\u0639\u0644\u0642!",
      "\u0627\u0644\u0634\u0627\u062A \u0645\u0648\u0644\u0639 \u0648\u0627\u0644\u0644\u0627\u064A\u0641 \u0632\u064A \u0627\u0644\u0641\u0644 \u2B50",
      "\u0647\u062F\u0641 \u0633\u064A\u0641 \u0627\u0644\u0628\u0631\u0642 \u0644\u0633\u0647 \u0641\u064A \u062F\u0645\u0627\u063A\u064A \u0644\u062D\u062F \u062F\u0644\u0648\u0642\u062A\u064A!",
      "\u064A\u0627 \u0633\u0644\u0627\u0645 \u0639\u0644\u0649 \u0627\u0644\u0634\u0631\u062D \u0627\u0644\u0645\u0628\u0633\u0637 \u062F\u0647 \u064A\u0627 \u0641\u0646\u0627\u0646",
      "\u0631\u0628\u0646\u0627 \u064A\u0648\u0641\u0642\u0643 \u064A\u0627 \u0645\u062D\u0645\u062F \u062F\u0627\u064A\u0645\u0627 \u0645\u0646\u0648\u0631\u0646\u0627",
      "\u0627\u0644\u0628\u062B \u062F\u0647 \u0623\u062D\u0644\u0649 \u0645\u0646 \u0627\u0644\u0645\u0627\u062A\u0634 \u0646\u0641\u0633\u0647 \u0648\u0627\u0644\u0644\u0647!",
      "\u0634\u063A\u0644 \u0639\u0627\u0644\u064A \u0623\u0648\u064A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646 \u0627\u0633\u062A\u0645\u0631!",
      "\u0643\u0644 \u0623\u0635\u062D\u0627\u0628\u064A \u0628\u064A\u062A\u0641\u0631\u062C\u0648\u0627 \u0639\u0644\u0649 \u0627\u0644\u0644\u0627\u064A\u0641 \u0645\u0639\u0627\u0646\u0627!",
      "\u0635\u0648\u062A\u0643 \u0641\u064A \u0627\u0644\u062A\u0639\u0644\u064A\u0642 \u0628\u064A\u062F\u064A \u0627\u0644\u0645\u0627\u062A\u0634 \u0637\u0639\u0645 \u062A\u0627\u0646\u064A!"
    ],
    TROLL: [
      "\u0627\u0646\u062A \u0645\u0634 \u0641\u0627\u0647\u0645 \u062D\u0627\u062C\u0629 \u0641\u064A \u0627\u0644\u0643\u0648\u0631\u0629 \u0627\u0635\u0644\u0627",
      "\u0627\u0642\u0641\u0644 \u0627\u0644\u0628\u062B \u062F\u0647 \u0635\u0648\u062A\u0643 \u0645\u0632\u0639\u062C \u0627\u0648\u064A",
      "\u0637\u0627\u0631\u0642 \u0627\u0644\u062C\u0645\u0644 \u062F\u0647 \u0644\u0627\u0639\u0628 \u0641\u0627\u0634\u0644 \u0648\u0645\u064A\u0639\u0631\u0641\u0634 \u064A\u0634\u0648\u0637",
      "\u064A\u0627 \u0639\u0645 \u0631\u0648\u062D \u0646\u0627\u0645 \u062F\u0647 \u062A\u062D\u0644\u064A\u0644 \u062A\u0639\u0628\u0627\u0646 \u062C\u062F\u0627",
      "\u0627\u0646\u062A \u0628\u062A\u062A\u0643\u0644\u0645 \u0643\u062A\u064A\u0631 \u0648\u0645\u0641\u064A\u0634 \u0623\u064A \u0641\u0627\u064A\u062F\u0629",
      "\u0627\u0644\u0628\u062B \u062F\u0647 \u0645\u0645\u0644 \u0623\u0648\u064A \u064A\u0644\u0627 \u0643\u0644\u0647 \u064A\u062E\u0631\u062C",
      "\u0641\u0631\u064A\u0642 \u0627\u0644\u0635\u0642\u0648\u0631 \u062F\u0647 \u0643\u0644\u0647 \u0644\u0627\u0639\u064A\u0628\u0629 \u0646\u0635 \u0643\u0645",
      "\u0628\u0637\u0644 \u0647\u0631\u064A \u0628\u0642\u0649 \u0632\u0647\u0642\u062A\u0646\u0627 \u0645\u0646 \u0627\u0644\u0643\u0644\u0627\u0645 \u062F\u0647",
      "\u0645\u062D\u0645\u062F \u062F\u0647 \u0645\u0634 \u0628\u064A\u0639\u0631\u0641 \u064A\u0642\u0631\u0623 \u0627\u0644\u0645\u0627\u062A\u0634 \u062E\u0627\u0644\u0635",
      "\u0625\u064A\u0647 \u0627\u0644\u0647\u0628\u0644 \u0627\u0644\u0644\u064A \u0628\u062A\u0642\u0648\u0644\u0647 \u062F\u0647 \u064A\u0627 \u0639\u0645!",
      "\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u062F\u0647 \u0643\u0644\u0647 \u0645\u0634 \u0641\u0627\u0647\u0645 \u062D\u0627\u062C\u0629 \u0641\u064A \u0627\u0644\u0644\u0639\u0628",
      "\u0623\u0648\u062D\u0634 \u0644\u0627\u064A\u0641 \u0634\u0641\u062A\u0647 \u0641\u064A \u062D\u064A\u0627\u062A\u064A \u0628\u062C\u062F",
      "\u0646\u0627\u062F\u064A \u0627\u0644\u0639\u0627\u0635\u0641\u0629 \u062F\u0647 \u0627\u0644\u0645\u0641\u0631\u0648\u0636 \u064A\u0644\u0639\u0628 \u0641\u064A \u0627\u0644\u0634\u0627\u0631\u0639",
      "\u0627\u0642\u0641\u0644 \u0627\u0644\u0645\u0627\u064A\u0643 \u0648\u0631\u064A\u062D\u0646\u0627 \u0634\u0648\u064A\u0629 \u064A\u0627 \u0639\u0645"
    ],
    SPAM: [
      "\u{1F525}\u{1F525}\u{1F525} \u0627\u0636\u063A\u0637 \u0647\u0646\u0627 \u0627\u0643\u0633\u0628 \u0645\u0648\u0628\u0627\u064A\u0644 \u0641\u0648\u0631\u0627 \u{1F525}\u{1F525}\u{1F525}",
      "\u062A\u062E\u0641\u064A\u0636\u0627\u062A \u0645\u062C\u0646\u0648\u0646\u0629 \u0627\u062F\u062E\u0644 \u0627\u0644\u0631\u0627\u0628\u0637 \u062D\u0627\u0644\u0627 \u{1F911}\u{1F911}\u{1F911}",
      "\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD\u26BD",
      "\u062A\u0627\u0628\u0639\u0648\u0646\u064A \u0627\u0631\u062F\u0647\u0627 \u0641\u0648\u0631\u0627\u0627\u0627\u0627\u0627\u0627\u0627\u0627 \u{1F4A5}\u{1F4A5}\u{1F4A5}",
      "\u0627\u0631\u0628\u062D \u062C\u0648\u0627\u064A\u0632 \u0636\u062E\u0645\u0629 \u0645\u0646 \u063A\u064A\u0631 \u062A\u0639\u0628 \u0627\u0636\u063A\u0637 \u0627\u0644\u0631\u0627\u0628\u0637",
      "\u{1F602}\u{1F602}\u{1F602}\u{1F923}\u{1F923}\u{1F923}\u{1F602}\u{1F602}\u{1F602}\u{1F923}\u{1F923}\u{1F923}",
      "\u0644\u0644\u0628\u064A\u0639 \u062A\u064A\u0634\u064A\u0631\u062A\u0627\u062A \u0645\u0642\u0644\u062F\u0629 \u0628\u0633\u0639\u0631 \u062E\u064A\u0627\u0644\u064A \u062A\u0648\u0627\u0635\u0644 \u062E\u0627\u0635",
      "\u0627\u0634\u062A\u0631\u0643 \u0641\u064A \u0642\u0646\u0627\u062A\u064A \u0648\u0647\u062A\u0644\u0627\u0642\u064A \u0645\u0641\u0627\u062C\u0623\u0629 \u{1F381}\u{1F381}\u{1F381}",
      "\u0627\u062F\u062E\u0644 \u0627\u0644\u0633\u062D\u0628 \u0627\u0644\u0633\u0631\u064A\u0639 \u0642\u0628\u0644 \u0645\u0627 \u064A\u062E\u0644\u0635 \u0627\u0644\u0631\u0627\u0628\u0637 \u0647\u0646\u0627",
      "\u{1F4E2}\u{1F4E2}\u{1F4E2} \u0625\u0639\u0644\u0627\u0646 \u0647\u0627\u0645 \u062C\u062F\u0627 \u0627\u062F\u062E\u0644 \u0628\u0633\u0631\u0639\u0629 \u{1F4E2}\u{1F4E2}\u{1F4E2}",
      "\u0643\u0633\u0628\u062A \u0645\u0644\u064A\u0648\u0646 \u062C\u0646\u064A\u0647 \u0645\u0646 \u0627\u0644\u0645\u0648\u0642\u0639 \u062F\u0647 \u0627\u0636\u063A\u0637 \u0627\u0644\u0622\u0646 \u{1F4B0}",
      "\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}\u{1F525}"
    ],
    QUESTION: [
      "\u064A\u0627 \u0643\u0627\u0628\u062A\u0646 \u0645\u064A\u0646 \u0623\u062D\u0633\u0646 \u0644\u0627\u0639\u0628 \u0641\u064A \u0645\u0627\u062A\u0634 \u0627\u0644\u0635\u0642\u0648\u0631\u061F",
      "\u062A\u0641\u062A\u0643\u0631 \u062E\u0637\u0629 \u0664 \u0663 \u0663 \u062A\u0646\u0641\u0639 \u0645\u0639 \u0646\u0627\u062F\u064A \u0627\u0644\u0639\u0627\u0635\u0641\u0629\u061F",
      "\u0647\u0648 \u0633\u064A\u0641 \u0627\u0644\u0628\u0631\u0642 \u0647\u064A\u0644\u0639\u0628 \u0623\u0633\u0627\u0633\u064A \u0627\u0644\u0645\u0627\u062A\u0634 \u0627\u0644\u062C\u0627\u064A\u061F",
      "\u0625\u064A\u0647 \u0631\u0623\u064A\u0643 \u0641\u064A \u062D\u0627\u0631\u0633 \u0646\u0627\u062F\u064A \u0627\u0644\u0646\u0633\u0631 \u0627\u0644\u0630\u0647\u0628\u064A \u0627\u0644\u062C\u062F\u064A\u062F\u061F",
      "\u0627\u0644\u0645\u0627\u062A\u0634 \u0627\u0644\u0646\u0647\u0627\u0626\u064A \u0647\u064A\u062A\u0644\u0639\u0628 \u0625\u0645\u062A\u0649 \u064A\u0627 \u0645\u062D\u0645\u062F\u061F",
      "\u0644\u064A\u0647 \u0645\u062F\u0631\u0628 \u0627\u0644\u0641\u0631\u0633\u0627\u0646 \u063A\u064A\u0651\u0631 \u0627\u0644\u0645\u0647\u0627\u062C\u0645 \u0628\u062F\u0631\u064A \u0643\u062F\u0629\u061F",
      "\u0645\u064A\u0646 \u0647\u062F\u0627\u0641 \u0627\u0644\u062F\u0648\u0631\u064A \u0644\u062D\u062F \u062F\u0644\u0648\u0642\u062A\u064A \u064A\u0627 \u0643\u0627\u0628\u062A\u0646\u061F",
      "\u062A\u062A\u0648\u0642\u0639 \u0645\u064A\u0646 \u064A\u0643\u0633\u0628 \u0627\u0644\u0643\u0627\u0633 \u0627\u0644\u0633\u0646\u0629 \u062F\u064A\u061F",
      "\u0647\u0644 \u0627\u0644\u062F\u0641\u0627\u0639 \u0645\u062D\u062A\u0627\u062C \u0644\u0627\u0639\u0628 \u062C\u062F\u064A\u062F \u0641\u064A \u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644\u0627\u062A\u061F",
      "\u0625\u0632\u0627\u064A \u0631\u0627\u0645\u064A \u0627\u0644\u0641\u0647\u062F \u0628\u064A\u0644\u0639\u0628 \u0628\u0627\u0644\u0633\u0631\u0639\u0629 \u062F\u064A \u0645\u0627 \u0634\u0627\u0621 \u0627\u0644\u0644\u0647\u061F",
      "\u0645\u0645\u0643\u0646 \u062A\u0634\u0631\u062D\u0644\u0646\u0627 \u0644\u064A\u0647 \u0627\u0644\u062D\u0643\u0645 \u062D\u0633\u0628 \u0627\u0644\u062A\u0633\u0644\u0644 \u062F\u0647\u061F",
      "\u0623\u062D\u0633\u0646 \u062A\u0634\u0643\u064A\u0644\u0629 \u0644\u0646\u0627\u062F\u064A \u0627\u0644\u0623\u0645\u0648\u0627\u062C \u0645\u0646 \u0648\u062C\u0647\u0629 \u0646\u0638\u0631\u0643 \u0625\u064A\u0647\u061F"
    ],
    RUMOR: [
      "\u0639\u0627\u062C\u0644: \u0633\u064A\u0641 \u0627\u0644\u0628\u0631\u0642 \u0645\u0636\u0649 \u0644\u0646\u0627\u062F\u064A \u0627\u0644\u0623\u0645\u0648\u0627\u062C \u0628\u0665\u0660\u0660 \u0645\u0644\u064A\u0648\u0646!",
      "\u0645\u0635\u062F\u0631 \u0633\u0631\u064A \u0628\u064A\u0642\u0648\u0644 \u0645\u062F\u0631\u0628 \u0627\u0644\u0635\u0642\u0648\u0631 \u0627\u0633\u062A\u0642\u0627\u0644 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629!",
      "\u0625\u0634\u0627\u0639\u0629 \u0623\u0643\u064A\u062F\u0629: \u0646\u0627\u062F\u064A \u0627\u0644\u0634\u0647\u0628 \u0647\u064A\u0634\u062A\u0631\u064A \u0643\u0644 \u0644\u0639\u064A\u0628\u0629 \u0627\u0644\u0639\u0627\u0635\u0641\u0629!",
      "\u0633\u0645\u0639\u062A \u0625\u0646 \u0643\u0631\u064A\u0645 \u0627\u0644\u0633\u0627\u062D\u0631 \u0647\u064A\u0639\u062A\u0632\u0644 \u0627\u0644\u0643\u0648\u0631\u0629 \u0627\u0644\u0623\u0633\u0628\u0648\u0639 \u0627\u0644\u062C\u0627\u064A!",
      "\u062E\u0628\u0631 \u062D\u0635\u0631\u064A: \u0627\u0644\u0627\u0633\u062A\u0627\u062F \u0627\u0644\u062C\u062F\u064A\u062F \u0647\u064A\u062A\u0628\u0646\u064A \u0641\u0648\u0642 \u0627\u0644\u0628\u062D\u0631!",
      "\u0648\u0627\u062D\u062F \u0635\u0627\u062D\u0628\u064A \u0642\u0627\u0644 \u062D\u0627\u0631\u0633 \u0627\u0644\u0641\u0631\u0633\u0627\u0646 \u0631\u0627\u064A\u062D \u062F\u0648\u0631\u064A \u0627\u0644\u0641\u0636\u0627\u0621!",
      "\u0639\u0627\u062C\u0644 \u062C\u062F\u0627: \u0627\u0644\u062F\u0648\u0631\u064A \u0647\u064A\u062A\u0644\u063A\u064A \u0628\u0643\u0631\u0629 \u0627\u0644\u0635\u0628\u062D \u0631\u0633\u0645\u064A!",
      "\u0628\u064A\u0642\u0648\u0644\u0648\u0627 \u0637\u0627\u0631\u0642 \u0627\u0644\u062C\u0645\u0644 \u0647\u064A\u0628\u0642\u0649 \u0645\u062F\u0631\u0628 \u0648\u062D\u0627\u0631\u0633 \u0633\u0648\u0627!",
      "\u0645\u0635\u062F\u0631 \u0645\u062C\u0647\u0648\u0644: \u0635\u0641\u0642\u0629 \u062A\u0628\u0627\u062F\u0644 \u0628\u0661\u0660 \u0644\u0627\u0639\u064A\u0628\u0629 \u0645\u0631\u0629 \u0648\u0627\u062D\u062F\u0629!",
      "\u062E\u0628\u0631 \u062E\u0637\u064A\u0631: \u062D\u0645\u062F\u064A \u0627\u0644\u0635\u0627\u0631\u0648\u062E \u0633\u0627\u0628 \u0627\u0644\u0643\u0648\u0631\u0629 \u0648\u0641\u062A\u062D \u0645\u0637\u0639\u0645!",
      "\u062A\u0633\u0631\u064A\u0628 \u0645\u0624\u0643\u062F: \u0627\u0644\u0645\u0627\u062A\u0634 \u0627\u0644\u062C\u0627\u064A \u0647\u064A\u062A\u0644\u0639\u0628 \u0628\u0643\u0648\u0631\u062A\u064A\u0646!",
      "\u0628\u064A\u0642\u0648\u0644\u0648\u0627 \u0646\u0627\u062F\u064A \u0627\u0644\u0646\u064A\u0644 \u0627\u0644\u062C\u062F\u064A\u062F \u0627\u0634\u062A\u0631\u0649 \u0637\u064A\u0627\u0631\u0629 \u0644\u0644\u0641\u0631\u064A\u0642!"
    ]
  };
;
var LEGEND_MESSAGES = [
    {
      author: "\u{1F451} \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0641\u0624\u0627\u062F (\u0636\u064A\u0641 \u0623\u0633\u0637\u0648\u0631\u064A)",
      text: "\u0645\u0633\u0627\u0621 \u0627\u0644\u062C\u0645\u0627\u0644 \u064A\u0627 \u0645\u062D\u0645\u062F! \u0628\u062B\u0643 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629 \u062D\u0627\u062C\u0629 \u062A\u0634\u0631\u0641 \u0628\u062C\u062F\u060C \u0643\u0645\u0644 \u064A\u0627 \u0646\u062C\u0645!"
    },
    {
      author: "\u{1F451} \u0627\u0644\u0645\u0639\u0644\u0645 \u0634\u0648\u0642\u064A \u0627\u0644\u0645\u0639\u0644\u0642",
      text: "\u0627\u0644\u0644\u0647 \u0639\u0644\u064A\u0643 \u064A\u0627 \u0627\u0628\u0646\u064A! \u062A\u062D\u0644\u064A\u0644 \u0639\u0627\u0644\u0645\u064A \u0648\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0643\u0644\u0647 \u0645\u0628\u0633\u0648\u0637 \u0645\u0639\u0627\u0643!"
    },
    {
      author: "\u{1F451} \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u0629 \u0623\u0628\u0648 \u0634\u0646\u0628",
      text: "\u064A\u0627 \u0633\u0644\u0627\u0645 \u064A\u0627 \u0645\u062D\u0645\u062F \u0639\u0644\u0649 \u0627\u0644\u062D\u0645\u0627\u0633 \u062F\u0647! \u062B\u0628\u062A \u0627\u0644\u0631\u0633\u0627\u0644\u0629 \u062F\u064A \u0644\u0644\u062C\u0645\u0647\u0648\u0631 \u0627\u0644\u062D\u0644\u0648!"
    },
    {
      author: "\u{1F451} \u0627\u0644\u0643\u0627\u0628\u062A\u0646 \u0633\u0645\u064A\u0631 \u0635\u0648\u062A \u0627\u0644\u0645\u0644\u0627\u0639\u0628",
      text: "\u062A\u062D\u064A\u0629 \u0643\u0628\u064A\u0631\u0629 \u0644\u0623\u062D\u0644\u0649 \u0645\u0639\u0644\u0642 \u0634\u0627\u0628! \u0627\u0644\u0634\u0627\u062A \u0628\u062A\u0627\u0639\u0643 \u0646\u0627\u0631 \u0627\u0644\u0646\u0647\u0627\u0631\u062F\u0629!"
    }
  ];
;
var REACTIONS_OK = [
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0627\u0644\u0644\u0647 \u0639\u0644\u064A\u0643 \u064A\u0627 \u0645\u0648\u062F! \u{1F44F}",
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0634\u063A\u0644 \u0639\u0627\u0644\u064A \u0623\u0648\u064A! \u{1F525}",
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u062A\u0633\u0644\u0645 \u0625\u064A\u062F\u0643 \u064A\u0627 \u0628\u0637\u0644! \u2B50",
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0627\u0644\u0634\u0627\u062A \u0628\u0642\u0649 \u0632\u064A \u0627\u0644\u0641\u0644! \u2728",
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0643\u062F\u0647 \u0627\u0644\u0643\u0644\u0627\u0645 \u0627\u0644\u0635\u062D! \u{1F4AA}",
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0623\u062D\u0644\u0649 \u0625\u062F\u0627\u0631\u0629 \u0634\u0627\u062A \u0641\u064A \u0627\u0644\u062F\u0646\u064A\u0627!"
  ];
;
var REACTIONS_LEGEND_PIN = [
    "\u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0627\u062A\u062C\u0646\u0646 \u0645\u0646 \u0627\u0644\u0641\u0631\u062D\u0629! \u0636\u064A\u0641 \u0623\u0633\u0637\u0648\u0631\u064A \u0645\u062A\u062B\u0628\u062A! \u{1F451}\u{1F525}",
    "\u0627\u0644\u0634\u0627\u062A \u0643\u0644\u0647 \u0628\u064A\u0633\u0642\u0641 \u0644\u0644\u0636\u064A\u0641 \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u064A! \u2B50\u{1F451}"
  ];
;
var REACTIONS_WRONG = {
    deletedHype: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0644\u064A\u0647 \u0645\u0633\u062D\u062A\u0647 \u062F\u0647 \u0643\u0627\u0646 \u0628\u064A\u0634\u062C\u0639! \u{1F620}",
    pinnedTroll: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0625\u0632\u0627\u064A \u062A\u062B\u0628\u062A \u0627\u0644\u0634\u062A\u064A\u0645\u0629 \u062F\u064A\u061F! \u0627\u0644\u0634\u0627\u062A \u0627\u062A\u0642\u0644\u0628! \u{1F621}",
    pinnedSpam: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u062B\u0628\u062A \u0625\u0639\u0644\u0627\u0646 \u0633\u0628\u0627\u0645\u061F! \u0625\u064A\u0647 \u062F\u0647 \u064A\u0627 \u0645\u0648\u062F! \u{1F926}",
    ignoredTroll: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0627\u0644\u062A\u0631\u0648\u0644 \u0644\u0633\u0647 \u0628\u064A\u063A\u0644\u0637 \u0648\u0627\u0644\u0633\u0645\u0651\u064A\u0629 \u0628\u062A\u0632\u064A\u062F! \u{1F624}",
    repliedSpam: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0645\u062A\u0636\u064A\u0639\u0634 \u0648\u0642\u062A\u0643 \u0648\u062A\u0631\u062F \u0639\u0644\u0649 \u0627\u0644\u0633\u0628\u0627\u0645! \u23F1\uFE0F",
    repliedTroll: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0645\u062A\u0631\u062F\u0634 \u0639\u0644\u0649 \u0627\u0644\u062A\u0631\u0648\u0644 \u062F\u0647 \u0628\u064A\u0641\u0631\u062D \u0643\u062F\u0629! \u{1F620}",
    wrongQuestion: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u062F\u0647 \u0633\u0624\u0627\u0644 \u062D\u0642\u064A\u0642\u064A \u0643\u0627\u0646 \u0639\u0627\u064A\u0632 \u0631\u062F! \u2753",
    rumorShouldIgnore: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0645\u062A\u062F\u064A\u0634 \u0627\u0644\u0625\u0634\u0627\u0639\u0629 \u0627\u0647\u062A\u0645\u0627\u0645\u060C \u062A\u062C\u0627\u0647\u0644\u0647\u0627 \u0628\u0633! \u{1F92B}",
    rumorShouldDelete: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A \u0628\u0642\u062A \u0628\u062A\u0648\u0644\u0639 \u0627\u0644\u0634\u0627\u062A\u060C \u0627\u0645\u0633\u062D\u0647\u0627 \u0641\u0648\u0631\u0627! \u{1F6AB}",
    legendMissed: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u062E\u0633\u0627\u0631\u0629! \u0636\u064A\u0639\u062A \u0631\u0633\u0627\u0644\u0629 \u0627\u0644\u0636\u064A\u0641 \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u064A! \u{1F605}",
    expiredToxic: "\u0627\u0644\u062C\u0645\u0647\u0648\u0631: \u0641\u064A \u062A\u0631\u0648\u0644 \u0648\u0633\u0628\u0627\u0645 \u0639\u062F\u0648\u0627 \u0645\u0646 \u063A\u064A\u0631 \u0645\u0633\u062D! \u2620\uFE0F"
  };
;
var ROUNDS = [
    {
      round: 1,
      title: "\u0627\u0644\u0628\u062B \u0627\u0644\u0627\u0641\u062A\u062A\u0627\u062D\u064A",
      duration: 45,
      spawnIntervalStart: 2.75,
      spawnIntervalEnd: 2.15,
      rumorAction: "ignore",
      ruleStripHint: "\u062A\u0634\u062C\u064A\u0639: \u062B\u0628\u0651\u062A | \u062A\u0631\u0648\u0644/\u0633\u0628\u0627\u0645: \u0627\u0645\u0633\u062D | \u0633\u0624\u0627\u0644: \u0631\u062F\u0651",
      maxActiveMessages: 6,
      messageLifetime: 13.5,
      legendChance: 0.06,
      toxicityDrift: 0.25,
      weights: { HYPE: 34, TROLL: 24, SPAM: 20, QUESTION: 22, RUMOR: 0 }
    },
    {
      round: 2,
      title: "\u0625\u0634\u0627\u0639\u0627\u062A \u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644\u0627\u062A",
      duration: 45,
      spawnIntervalStart: 2.4,
      spawnIntervalEnd: 1.85,
      rumorAction: "ignore",
      ruleAlert: "\u062C\u062F\u064A\u062F \u0641\u064A \u0627\u0644\u062C\u0648\u0644\u0629 \u0662: \u0625\u0634\u0627\u0639\u0627\u062A \u0627\u0644\u0627\u0646\u062A\u0642\u0627\u0644\u0627\u062A \u0648\u0635\u0644\u062A! \u062A\u062C\u0627\u0647\u0644 \u0627\u0644\u0625\u0634\u0627\u0639\u0629 \u0648\u0645\u062A\u062F\u064A\u0647\u0627\u0634 \u0627\u0647\u062A\u0645\u0627\u0645!",
      ruleStripHint: "\u0627\u0644\u0625\u0634\u0627\u0639\u0629 \u0641\u064A \u0627\u0644\u062C\u0648\u0644\u0629 \u062F\u064A: \u062A\u062C\u0627\u0647\u0644\u0647\u0627 \u{1F92B}",
      maxActiveMessages: 6,
      messageLifetime: 12.5,
      legendChance: 0.08,
      toxicityDrift: 0.4,
      weights: { HYPE: 25, TROLL: 22, SPAM: 18, QUESTION: 17, RUMOR: 18 }
    },
    {
      round: 3,
      title: "\u0639\u0627\u0635\u0641\u0629 \u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A",
      duration: 45,
      spawnIntervalStart: 2.15,
      spawnIntervalEnd: 1.62,
      rumorAction: "delete",
      ruleAlert: "\u062A\u0646\u0628\u064A\u0647 \u0645\u0647\u0645! \u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A \u0628\u0642\u062A \u0628\u062A\u0648\u0644\u0639 \u0627\u0644\u0634\u0627\u062A! \u0645\u0646 \u062F\u0644\u0648\u0642\u062A\u064A \u0627\u0645\u0633\u062D \u0627\u0644\u0625\u0634\u0627\u0639\u0629 \u0641\u0648\u0631\u0627!",
      ruleStripHint: "\u0642\u0627\u0646\u0648\u0646 \u062C\u062F\u064A\u062F: \u0627\u0645\u0633\u062D \u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A \u0641\u0648\u0631\u0627! \u{1F6AB}",
      maxActiveMessages: 7,
      messageLifetime: 11.5,
      legendChance: 0.09,
      toxicityDrift: 0.55,
      weights: { HYPE: 22, TROLL: 24, SPAM: 18, QUESTION: 15, RUMOR: 21 }
    },
    {
      round: 4,
      title: "\u062F\u064A\u0631\u0628\u064A \u0627\u0644\u0646\u0627\u0631",
      duration: 45,
      spawnIntervalStart: 1.85,
      spawnIntervalEnd: 1.4,
      rumorAction: "delete",
      ruleAlert: "\u062F\u064A\u0631\u0628\u064A \u0627\u0644\u0646\u0627\u0631! \u0627\u0644\u062A\u0631\u0648\u0644 \u0648\u0627\u0644\u0633\u0628\u0627\u0645 \u0632\u0627\u062F\u0648\u0627 \u0623\u0648\u064A\u060C \u0648\u0627\u0633\u062A\u062E\u062F\u0645 \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0644\u0645\u0627 \u064A\u062A\u0634\u062D\u0646!",
      ruleStripHint: "\u0633\u0631\u0639\u0629 \u0639\u0627\u0644\u064A\u0629: \u0627\u0645\u0633\u062D \u0627\u0644\u062A\u0631\u0648\u0644 \u0648\u0627\u0644\u0633\u0628\u0627\u0645 \u0648\u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A!",
      maxActiveMessages: 7,
      messageLifetime: 10.5,
      legendChance: 0.11,
      toxicityDrift: 0.72,
      weights: { HYPE: 20, TROLL: 28, SPAM: 20, QUESTION: 13, RUMOR: 19 }
    },
    {
      round: 5,
      title: "\u0627\u0644\u0646\u0647\u0627\u0626\u064A \u0627\u0644\u0643\u0628\u064A\u0631",
      duration: 45,
      spawnIntervalStart: 1.6,
      spawnIntervalEnd: 1.18,
      rumorAction: "delete",
      ruleAlert: "\u0627\u0644\u0646\u0647\u0627\u0626\u064A \u0627\u0644\u0643\u0628\u064A\u0631! \u0627\u0644\u0634\u0627\u062A \u0645\u0648\u0644\u0639 \u0646\u0627\u0631\u060C \u062D\u0627\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u0628\u062B \u064A\u0627 \u0623\u0633\u0637\u0648\u0631\u0629 \u0627\u0644\u0625\u062F\u0627\u0631\u0629!",
      ruleStripHint: "\u0627\u0644\u0646\u0647\u0627\u0626\u064A: \u062B\u0628\u0651\u062A \u0627\u0644\u0636\u064A\u0641 \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u064A \u0648\u0627\u0644\u062A\u0634\u062C\u064A\u0639 \u0648\u0627\u0645\u0633\u062D \u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A!",
      maxActiveMessages: 8,
      messageLifetime: 9.8,
      legendChance: 0.13,
      toxicityDrift: 0.9,
      weights: { HYPE: 19, TROLL: 29, SPAM: 20, QUESTION: 12, RUMOR: 20 }
    }
  ];
;
function getRoundTip(won, stars, round, toxicEnd) {
    if (!won || toxicEnd) {
      if (round >= 3) {
        return "\u0646\u0635\u064A\u062D\u0629: \u0627\u0645\u0633\u062D \u0627\u0644\u062A\u0631\u0648\u0644 \u0648\u0627\u0644\u0633\u0628\u0627\u0645 \u0648\u0627\u0644\u0625\u0634\u0627\u0639\u0627\u062A \u0628\u0633\u0631\u0639\u0629\u060C \u0648\u0641\u0639\u0651\u0644 \u062F\u0631\u0639 \u0627\u0644\u062D\u0645\u0627\u0633 \u0623\u0648\u0644 \u0645\u0627 \u064A\u062A\u0634\u062D\u0646!";
      }
      return "\u0646\u0635\u064A\u062D\u0629: \u0631\u0643\u0651\u0632 \u062A\u0645\u0633\u062D \u0627\u0644\u062A\u0631\u0648\u0644 \u0648\u0627\u0644\u0633\u0628\u0627\u0645 \u0628\u062F\u0631\u064A \u0642\u0628\u0644 \u0645\u0627 \u0627\u0644\u0633\u0645\u0651\u064A\u0629 \u062A\u0648\u0635\u0644 \u0661\u0660\u0660 \u0648\u062A\u0642\u0641\u0644 \u0627\u0644\u0628\u062B!";
    }
    if (stars === 3) {
      return "\u0646\u0635\u064A\u062D\u0629: \u0625\u0646\u062A \u0645\u0648\u062F \u0639\u0627\u0644\u0645\u064A! \u062D\u0627\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u0643\u0648\u0645\u0628\u0648 \u0648\u062B\u0628\u0651\u062A \u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0636\u064A\u0641 \u0627\u0644\u0623\u0633\u0637\u0648\u0631\u064A \u062F\u0627\u064A\u0645\u0627!";
    }
    if (stars === 2) {
      return "\u0646\u0635\u064A\u062D\u0629: \u0623\u062F\u0627\u0621 \u062D\u0644\u0648 \u062C\u062F\u0627! \u062B\u0628\u0651\u062A \u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u062A\u0634\u062C\u064A\u0639 \u0623\u0643\u062A\u0631 \u0639\u0634\u0627\u0646 \u062A\u0648\u0635\u0644 \u0644 \u0663 \u0646\u062C\u0648\u0645 \u0643\u0627\u0645\u0644\u0629!";
    }
    return "\u0646\u0635\u064A\u062D\u0629: \u0646\u062C\u062D\u062A \u062A\u0639\u062F\u064A \u0627\u0644\u062C\u0648\u0644\u0629! \u062D\u0627\u0648\u0644 \u062A\u0632\u0648\u062F \u0627\u0644\u062D\u0645\u0627\u0633 \u0648\u062A\u0642\u0644\u0644 \u0627\u0644\u063A\u0644\u0637\u0627\u062A \u0639\u0634\u0627\u0646 \u062A\u0643\u0633\u0628 \u0646\u062C\u0648\u0645 \u0623\u0643\u062A\u0631!";
  }
;
function renderMohamedSVG(mood, size = 160) {
    const isPanicked = mood === "panicked" || mood === "defeated";
    const isStressed = mood === "stressed";
    const isHyped = mood === "hyped" || mood === "celebrating";
    const isShielded = mood === "shielded";
    let eyesSvg = `
    <ellipse cx="78" cy="86" rx="6.5" ry="7.5" fill="#050914"/>
    <circle cx="80" cy="83.5" r="2.2" fill="#ffffff"/>
    <ellipse cx="122" cy="86" rx="6.5" ry="7.5" fill="#050914"/>
    <circle cx="124" cy="83.5" r="2.2" fill="#ffffff"/>
  `;
    if (mood === "celebrating") {
      eyesSvg = `
      <path d="M68 88 Q78 76 88 88" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
      <path d="M112 88 Q122 76 132 88" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
    `;
    } else if (mood === "defeated") {
      eyesSvg = `
      <path d="M71 80 L85 92 M85 80 L71 92" stroke="#050914" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M115 80 L129 92 M129 80 L115 92" stroke="#050914" stroke-width="4.5" stroke-linecap="round"/>
    `;
    } else if (isPanicked) {
      eyesSvg = `
      <circle cx="78" cy="86" r="10" fill="#ffffff" stroke="#050914" stroke-width="3.5"/>
      <circle cx="78" cy="86" r="3.5" fill="#050914"/>
      <circle cx="122" cy="86" r="10" fill="#ffffff" stroke="#050914" stroke-width="3.5"/>
      <circle cx="122" cy="86" r="3.5" fill="#050914"/>
    `;
    }
    let browsSvg = `
    <path d="M66 72 Q78 65 89 72" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
    <path d="M111 72 Q122 65 134 72" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
  `;
    if (isStressed || isPanicked) {
      browsSvg = `
      <path d="M66 74 Q78 68 89 65" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
      <path d="M111 65 Q122 68 134 74" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
    `;
    } else if (isHyped) {
      browsSvg = `
      <path d="M65 68 Q78 58 90 68" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
      <path d="M110 68 Q122 58 135 68" fill="none" stroke="#050914" stroke-width="5" stroke-linecap="round"/>
    `;
    }
    let mouthSvg = `
    <path d="M84 109 Q100 123 116 109" fill="#ffffff" stroke="#050914" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  `;
    if (isHyped) {
      mouthSvg = `
      <path d="M80 105 Q100 132 120 105 Z" fill="#b81d2c" stroke="#050914" stroke-width="4" stroke-linejoin="round"/>
      <path d="M85 106 L115 106 L112 112 L88 112 Z" fill="#ffffff"/>
      <ellipse cx="100" cy="119" rx="9" ry="4.5" fill="#ff707d"/>
    `;
    } else if (isStressed) {
      mouthSvg = `
      <path d="M84 114 Q92 108 100 114 Q108 120 116 114" fill="none" stroke="#050914" stroke-width="4.5" stroke-linecap="round"/>
    `;
    } else if (isPanicked) {
      mouthSvg = `
      <ellipse cx="100" cy="115" rx="13" ry="10" fill="#b81d2c" stroke="#050914" stroke-width="4"/>
      <path d="M90 111 L110 111" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>
    `;
    }
    let fxSvg = "";
    if (isStressed || isPanicked) {
      fxSvg += `
      <path d="M142 64 Q148 76 142 82 Q136 76 142 64 Z" fill="#6be2ff" stroke="#050914" stroke-width="2.5"/>
    `;
    }
    if (isHyped) {
      fxSvg += `
      <path d="M26 42 L31 52 L42 54 L33 61 L35 72 L26 66 L17 72 L19 61 L10 54 L21 52 Z" fill="#f8c630" stroke="#050914" stroke-width="2.5"/>
      <path d="M174 36 L178 44 L187 46 L180 51 L182 60 L174 55 L166 60 L168 51 L161 46 L170 44 Z" fill="#26d97f" stroke="#050914" stroke-width="2.5"/>
    `;
    }
    if (isShielded) {
      fxSvg += `
      <circle cx="100" cy="100" r="90" fill="rgba(56,242,255,0.14)" stroke="#38f2ff" stroke-width="5" stroke-dasharray="14 8"/>
    `;
    }
    return `
    <svg width="${size}" height="${size}" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="bgGlow-${mood}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${isPanicked ? "#5c1824" : isShielded ? "#0f4c6e" : "#254285"}"/>
          <stop offset="100%" stop-color="#101b37"/>
        </linearGradient>
      </defs>

      <!-- Studio backdrop rays -->
      <rect width="200" height="200" fill="url(#bgGlow-${mood})"/>
      <polygon points="100,100 10,0 55,0" fill="rgba(248,198,48,0.09)"/>
      <polygon points="100,100 145,0 190,0" fill="rgba(248,198,48,0.09)"/>
      <polygon points="100,100 0,80 0,130" fill="rgba(248,198,48,0.06)"/>
      <polygon points="100,100 200,80 200,130" fill="rgba(248,198,48,0.06)"/>

      <!-- Shoulders & Original Studio Hoodie (navy & gold stripes, zero club logos) -->
      <path d="M32 200 C36 154 64 142 100 142 C136 142 164 154 168 200 Z" fill="#18274d" stroke="#050914" stroke-width="5.5"/>
      <path d="M62 148 L78 200 L122 200 L138 148" fill="#f8c630" stroke="#050914" stroke-width="4.5"/>
      <path d="M84 148 L100 174 L116 148" fill="#101b37" stroke="#050914" stroke-width="4"/>
      <circle cx="100" cy="184" r="6" fill="#26d97f" stroke="#050914" stroke-width="3"/>

      <!-- Neck -->
      <rect x="84" y="128" width="32" height="24" rx="10" fill="#d9976c" stroke="#050914" stroke-width="4.5"/>

      <!-- Headset Band -->
      <path d="M44 92 C44 30 156 30 156 92" fill="none" stroke="#f8c630" stroke-width="14" stroke-linecap="round"/>
      <path d="M44 92 C44 30 156 30 156 92" fill="none" stroke="#050914" stroke-width="19" stroke-linecap="round" opacity="0.25"/>
      <path d="M46 92 C46 34 154 34 154 92" fill="none" stroke="#050914" stroke-width="4.5" stroke-linecap="round"/>

      <!-- Ears -->
      <ellipse cx="52" cy="96" rx="10" ry="14" fill="#d9976c" stroke="#050914" stroke-width="4.5"/>
      <ellipse cx="148" cy="96" rx="10" ry="14" fill="#d9976c" stroke="#050914" stroke-width="4.5"/>

      <!-- Face -->
      <rect x="54" y="46" width="92" height="90" rx="40" fill="#e6a67c" stroke="#050914" stroke-width="5"/>

      <!-- Cheek highlights -->
      <ellipse cx="69" cy="100" rx="7" ry="4" fill="#ff8a80" opacity="0.45"/>
      <ellipse cx="131" cy="100" rx="7" ry="4" fill="#ff8a80" opacity="0.45"/>

      <!-- Stylized Comic Hair -->
      <path d="M52 72 C52 38 78 28 104 30 C130 32 148 44 148 72 C138 56 122 50 104 52 C84 54 66 54 52 72 Z" fill="#141824" stroke="#050914" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="M88 32 Q102 22 118 33" fill="none" stroke="#2c3552" stroke-width="4" stroke-linecap="round"/>

      <!-- Light goatee / beard trim for Egyptian streamer vibe -->
      <path d="M72 118 Q100 144 128 118 Q122 136 100 138 Q78 136 72 118 Z" fill="#1a1f2e" opacity="0.88"/>

      <!-- Nose -->
      <path d="M98 90 Q105 97 97 101" fill="none" stroke="#050914" stroke-width="3.5" stroke-linecap="round"/>

      <!-- Eyes, Brows, Mouth -->
      ${browsSvg}
      ${eyesSvg}
      ${mouthSvg}

      <!-- Chunky Broadcast Headset Earcups -->
      <rect x="33" y="75" width="21" height="40" rx="10" fill="#f8c630" stroke="#050914" stroke-width="4.5"/>
      <rect x="38" y="83" width="11" height="24" rx="5" fill="#18274d" stroke="#050914" stroke-width="2.5"/>
      <rect x="146" y="75" width="21" height="40" rx="10" fill="#f8c630" stroke="#050914" stroke-width="4.5"/>
      <rect x="151" y="83" width="11" height="24" rx="5" fill="#18274d" stroke="#050914" stroke-width="2.5"/>

      <!-- Boom Microphone -->
      <path d="M44 110 Q48 132 82 128" fill="none" stroke="#050914" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M44 110 Q48 132 82 128" fill="none" stroke="#cbd6f0" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="86" cy="127" rx="9" ry="6.5" fill="#26d97f" stroke="#050914" stroke-width="3.5"/>

      <!-- Studio Desk Mic silhouette at bottom corner -->
      <rect x="150" y="156" width="16" height="28" rx="8" fill="#cbd6f0" stroke="#050914" stroke-width="3.5"/>
      <line x1="154" y1="164" x2="162" y2="164" stroke="#050914" stroke-width="2.5"/>
      <line x1="154" y1="171" x2="162" y2="171" stroke="#050914" stroke-width="2.5"/>
      <path d="M158 184 L158 200" stroke="#050914" stroke-width="5"/>

      ${fxSvg}
    </svg>
  `;
  }
;
var ICONS = {
    pin: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 4L20 9L16 13L17 18L12 13L6 19L5 18L11 12L6 7L11 8L15 4Z" fill="#050914" stroke="#050914" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
    delete: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7H20M9 7V4H15V7M7 7L8 20H16L17 7" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="11" x2="10" y2="16" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round"/><line x1="14" y1="11" x2="14" y2="16" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round"/></svg>`,
    reply: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5H20V16H11L6 20V16H4V5Z" fill="#050914" stroke="#050914" stroke-width="2" stroke-linejoin="round"/><circle cx="9" cy="10.5" r="1.4" fill="#74d0ff"/><circle cx="12" cy="10.5" r="1.4" fill="#74d0ff"/><circle cx="15" cy="10.5" r="1.4" fill="#74d0ff"/></svg>`,
    ignore: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="#ffffff" stroke-width="2.5"/><line x1="6.5" y1="6.5" x2="17.5" y2="17.5" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/></svg>`,
    soundOn: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9H8L13 5V19L8 15H4V9Z" fill="#f8c630" stroke="#050914" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.5 8.5C18 10 18 14 16.5 15.5M19 6C21.5 9 21.5 15 19 18" stroke="#f8c630" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    soundOff: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9H8L13 5V19L8 15H4V9Z" fill="#8b9bc4" stroke="#050914" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 9L21 15M21 9L16 15" stroke="#ff4757" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    pause: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.5" fill="#f8c630" stroke="#050914" stroke-width="1.6"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.5" fill="#f8c630" stroke="#050914" stroke-width="1.6"/></svg>`,
    starFilled: `<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L14.9 8.2L21.7 9.1L16.7 13.8L18 20.6L12 17.3L6 20.6L7.3 13.8L2.3 9.1L9.1 8.2L12 2Z" fill="#f8c630" stroke="#050914" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
    starEmpty: `<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L14.9 8.2L21.7 9.1L16.7 13.8L18 20.6L12 17.3L6 20.6L7.3 13.8L2.3 9.1L9.1 8.2L12 2Z" fill="#18274d" stroke="#050914" stroke-width="1.8" stroke-linejoin="round"/></svg>`
  };
;
var HOST_STORAGE_TIMEOUT_MS = 2e3;
;
var timedOutStorages = /* @__PURE__ */ new WeakSet();
;
function getPillowfort() {
    return globalThis.pillowfort;
  }
;
function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
;
function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
;
function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
;
async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
;
async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }
;
function mirrorAutoSaveToLocalStorage(data, options) {
    if (data === void 0 || data === null) return;
    if (options.key) {
      writeLocalStorage(options.key, data);
    } else if (typeof data === "object" && !Array.isArray(data)) {
      for (const [k, v] of Object.entries(data)) {
        if (v !== void 0) writeLocalStorage(k, v);
      }
    }
  }
;
async function persistAutoSaveResult(data, options) {
    if (data === void 0 || data === null) return;
    if (options.key) {
      await saveState(options.key, data);
    } else if (typeof data === "object" && !Array.isArray(data)) {
      await Promise.all(
        Object.entries(data).filter(([, v]) => v !== void 0).map(([k, v]) => saveState(k, v))
      );
    }
  }
;
