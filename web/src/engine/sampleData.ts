/**
 * Public-domain-style sample texts with planted differences across all 4 categories:
 * 1. Major structural changes: rewritten paragraph, newly added paragraph, and a reordered paragraph with inner edits.
 * 2. Vocabulary edits: 1-to-few word substitutions ("outmaneuver" -> "outsmart", "meticulous" -> "careful", etc.).
 * 3. Punctuation & spelling tweaks: comma/semicolon, exclamation mark, and hyphenation/punctuation tweaks.
 * 4. Extraction artifacts: standalone page numbers, running headers, figure captions & photo credits,
 *    cipher/frequency table artifacts, hyphenated line breaks, missing ligatures ("difficult" -> "dicult",
 *    "first" -> "rst"), and word-spacing splits ("hand press" -> "handpress").
 */

export const SAMPLE_LABEL_A = 'edition_1892_scan.txt';
export const SAMPLE_LABEL_B = 'edition_1904_revised.txt';

export const SAMPLE_TEXT_A = `THE ART OF EARLY PRINTING
14

In the fifteenth century, movable type transformed the way scholars preserved and shared knowledge across Europe. Master printers relied on a wooden hand press to produce hundreds of clear impressions in a single afternoon, an achievement that previously required weeks of laborious copying by hand.

Figure 1 Wooden screw press in Mainz (photo credit 1.4)

Because metal type wore down unevenly, every workshop kept a meticulous apprentice whose primary duty was to inspect each galley proof before the final run began. Even a difficult passage containing rare symbols or marginal notes was checked twice to prevent errors from spreading into later printings.

CHAPTER II: WORKSHOP METHODS
15

Paper mills supplied heavy rag sheets that absorbed oil-based ink without bleeding through the reverse side. Printers dampened the paper overnight so the fibers would soften and take a crisp impression from the inked forms.

Plain alphabet a b c d e f g h i j k l m n o p q r s t u v w x y z
Letter Percentage
e 12.7
t 9.1

During the first decades of the trade, guild masters tried to outmaneuver rival towns by guarding their punch-cutting techniques and secretly refining their alloy mixtures of lead, tin, and antimony.

Universities quickly established licensed presses near their lecture halls, commissioning grammars, astronomical tables, and legal commentaries for students who had previously copied every treatise from dictation.

The early catalogues of Venice and Basel reveal how quickly classical treatises, astronomical charts, and travel narratives reached ordinary readers. Bookbinders worked beside type-
founders in narrow streets where merchants bargained for unbound quires stacked to the rafters.

By the close of the sixteenth century, libraries across Europe preserved thousands of printed volumes whose margins still carry the handwritten notes of their earliest owners.
`;

export const SAMPLE_TEXT_B = `THE ART OF EARLY PRINTING
22

In the fifteenth century, movable type transformed the way scholars preserved and shared knowledge across Europe. Master printers relied on a wooden handpress to produce hundreds of clear impressions in a single afternoon; an achievement that previously required weeks of laborious copying by hand!

Because metal type wore down unevenly, every workshop kept a careful apprentice whose primary duty was to inspect each galley proof before the final run began. Even a dicult passage containing rare symbols or marginal notes was checked twice to prevent errors from spreading into later printings.

23
CHAPTER II: WORKSHOP METHODS

During the rst decades of the trade, guild masters tried to outsmart rival towns by guarding their punch-cutting techniques and quietly refining their alloy mixtures of lead, tin, and antimony.

Universities quickly established licensed presses near their lecture halls, commissioning grammars, astronomical tables, and legal commentaries for students who had previously copied every treatise from dictation.

International book fairs in Frankfurt and Lyon standardized page formats, introduced printed title pages, and established networks of traveling booksellers who carried pocket editions from university towns to distant seaports.

By the close of the sixteenth century, libraries across Europe preserved thousands of printed volumes whose margins still carry the handwritten notes of their earliest owners.

Paper mills supplied sturdy rag sheets that absorbed oil-based ink without bleeding through the reverse side. Printers dampened the paper overnight so the fibers would soften and receive a crisp impression from the inked forms.
`;
