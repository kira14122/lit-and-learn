// vocabLesson.ts
// The request for a vocabulary lesson: activities, then speaking with the new words, and a word list to keep. No guided discovery.
// Every kind of lesson (phrasal verbs, prepositions, prefixes…) has its own ideas and its own typical mistakes, and every level has its own words.
// The answer comes back in the same form as a grammar lesson (guidedLesson.ts).
import { formatOf, guidedCheck, one } from './guidedLesson';
import type { GuidedDoc } from './guidedLesson';

export const LEVELS = ['A2', 'B1', 'B2', 'C1'] as const;
export type Level = typeof LEVELS[number];
export interface VocabAsk { kind: string; focus: string; level: string; n: string; /** The activities, in this order. */ acts: string[]; /** Words that must be in the lesson. */ words: string; /** The text that the class has read. */ from: string; hard: string }

/** What a level means for the words and the sentences. */
const LEVEL: Record<Level, string> = {
  A2: 'Only very common words that people need every day. Sentences of 6 to 10 words, in simple tenses. Meanings in very easy words.',
  B1: 'Common words that adults need at work, at home and in the city. Sentences of 9 to 15 words. Meanings in easy words.',
  B2: 'Useful words that B1 students do not use yet, also more abstract or formal ones. Sentences of 12 to 20 words, with different tenses.',
  C1: 'Precise, less common words that educated Americans really use at work, in the news and in good conversation. No rare or old words. Natural, longer sentences. Small differences in meaning and tone are important.',
};

// ── The activities ──────────────────────────────────────────────────────────
export interface Act { key: string; name: string; /** The example in the format of the website. */ how: (n: number) => string }
export const ACTS: Act[] = [
  { key: 'abc', name: 'Multiple choice (a, b, c)', how: n => `Multiple choice. CHOOSE with ${n} sentences, and three choices in each: I need a cup of {strong | hard | thick} coffee to wake up. The wrong choices are the same kind of word and close in meaning, so students have to know the right partner, but an American would never say them here. If the word before the gap is a or an, all three choices must fit after it.` },
  { key: 'gaps', name: 'Gaps with a word box', how: n => `Gaps with a word box. A BOX, then QUESTIONS with ${Math.min(n, 8)} sentences. One gap in each, and each word of the box is used once.` },
  { key: 'form', name: 'Word formation', how: n => `Word formation. QUESTIONS with ${n} sentences. The base word stands after the gap in parentheses: It was a very [peaceful] (peace) weekend.` },
  { key: 'swap', name: 'Replace the words in italics', how: () => 'Replace the words in italics. A BOX, then QUESTIONS with 6 or 7 sentences. The easy words stand between _ _, and the answer comes at the end: They _canceled_ the picnic because of the rain. [called off]' },
  { key: 'text', name: 'A text or conversation with gaps', how: () => 'A text with gaps. One STORY (an email, a message, a short article, or a conversation with "Name: ..." lines) of 80 to 120 words, with 6 to 8 gaps in it. Before it, a BOX with the words, or a SAY that tells students exactly what to write, for example one preposition.' },
  { key: 'match', name: 'Match', how: () => 'Match. MATCH with 6 to 8 pairs: a word and its meaning, a situation and its phrase, or two halves of a sentence.' },
  { key: 'sort', name: 'Sort into groups', how: () => 'Sort. SORT with 2 or 3 groups, and 3 or 4 words in each.' },
  { key: 'fix', name: 'Correct the mistakes', how: () => 'Correct the mistakes. QUESTIONS with 6 sentences. Each has one mistake that real learners make, and then the whole correct sentence: She made her homework. [She did her homework.]' },
];
export const actOf = (key: string): Act | undefined => ACTS.find(a => a.key === key);

// ── The kinds of lessons ────────────────────────────────────────────────────
const all = LEVELS.join(' '), F = (s: string, lv = all): [string, string] => [s, lv];
export const BEST = 'The most useful ones for this level';
export interface VocabKind { key: string; name: string; /** Ideas, each with its levels. */ focus: [string, string][]; /** The activities that fit best. */ acts: string[]; /** How to use the activities here. */ how: string; /** What often goes wrong. */ care: string; /** The number of words is a number of… */ of: string }
export const VOCAB: VocabKind[] = [
  { key: 'phrasal', name: 'Phrasal verbs', of: 'phrasal verbs', acts: ['abc', 'swap', 'text', 'fix'],
    focus: [F('Daily routine and home', 'A2 B1'), F('Work and the office', 'B1 B2 C1'), F('Travel and getting around', 'A2 B1 B2'), F('Friends and relationships', 'B1 B2'), F('Emotions', 'B1 B2'), F('Food and eating out', 'B1 B2'), F('Phone, computer and internet', 'A2 B1'), F('Phrasal verbs with get', 'B1 B2'), F('Phrasal verbs with take', 'B1 B2'), F('Phrasal verbs with up and out', 'B1 B2'), F('Three words: look forward to, put up with', 'B1 B2 C1'), F('News and business', 'B2 C1')],
    how: 'In the multiple choice, the three choices have the same verb with different particles (called off, called out, called back), or the same particle with different verbs. In the other activities, students also change the tense. In the mistakes, use wrong particles and a wrong place of it and them (turned down it).',
    care: 'Teach one meaning of each phrasal verb, and use only this meaning in the whole lesson. Check for each verb if it can be separated: turn it down, but look into it. Never put it or them after the particle of a verb that can be separated, except as a mistake to correct.' },
  { key: 'prep', name: 'Prepositions', of: 'words with their prepositions', acts: ['abc', 'gaps', 'text', 'fix'],
    focus: [F('Adjective + preposition: good at, proud of'), F('Verb + preposition: depend on, apologize for'), F('Noun + preposition: reason for, increase in', 'B1 B2 C1'), F('Preposition + -ing: tired of waiting', 'B1 B2'), F('Time: in, on, at', 'A2 B1'), F('Place: in, on, at', 'A2 B1'), F('Movement: into, through, across, along', 'A2 B1'), F('for, since, during, until, by', 'B1 B2'), F('Set phrases: on time, by mistake, on purpose', 'B1 B2'), F('Formal phrases: in terms of, on behalf of', 'B2 C1')],
    how: 'In the multiple choice and in the text, the gap is only the preposition. In the gaps with a box, the box has the words before the preposition (proud, famous), and the preposition stands in the sentence. In the mistakes, use the wrong prepositions that learners really say (depends of, married with).',
    care: 'For each gap, try all the common prepositions: in, on, at, to, for, of, with, about, from, by. If two are possible in American English (good at / good with, worried about / worried for), change the sentence. When a verb follows the preposition, it has -ing.' },
  { key: 'colloc', name: 'Collocations', of: 'collocations', acts: ['abc', 'gaps', 'match', 'fix'],
    focus: [F('Make, do and take', 'A2 B1'), F('Have, take and get', 'A2 B1'), F('Adjective + noun: heavy rain, strong coffee', 'B1 B2'), F('Verb + noun: pay attention, break a promise', 'B1 B2'), F('Verb + noun: work and meetings', 'B1 B2'), F('Verb + noun: study and exams', 'A2 B1 B2'), F('Adverb + adjective: highly unlikely, deeply concerned', 'B2 C1'), F('Strong adjective + noun: stark contrast, fierce competition', 'B2 C1'), F('Strong verb + noun: bridge the gap, raise concerns', 'B2 C1'), F('Formal collocations for academic writing', 'C1')],
    how: 'The gap is always the word that learners get wrong: the adjective or the verb, and not the noun. The wrong choices mean almost the same, but do not go with this noun (heavy rain, not strong rain).',
    care: 'Before you use a noun, check that none of the other words in the box or in the choices also goes with it. Teach only strong collocations that Americans really use.' },
  { key: 'idiom', name: 'Idioms', of: 'idioms', acts: ['match', 'abc', 'text', 'fix'],
    focus: [F('Everyday conversation', 'A2 B1 B2'), F('Time', 'B1 B2'), F('Work and business', 'B1 B2 C1'), F('Feelings', 'B1 B2 C1'), F('Food', 'B1 B2'), F('The body: a cold shoulder, keep an eye on', 'B1 B2 C1'), F('Weather', 'B1 B2'), F('Success and failure', 'B2 C1'), F('Discussion and opinion', 'B2 C1')],
    how: 'First match the idioms with their meanings. Then use them in situations that make the meaning clear. In the mistakes, one word of the idiom is wrong (call it the day).',
    care: 'Use only idioms that Americans really say today, never old or rare ones, and write the exact form.' },
  { key: 'prefix', name: 'Prefixes', of: 'words with prefixes', acts: ['sort', 'form', 'abc', 'fix'],
    focus: [F('Opposites with un- and dis-', 'A2 B1'), F('Opposites with un-, in-, im-, ir-, il-', 'B1 B2'), F('re- (again) and mis- (wrongly)', 'B1 B2'), F('over- and under- (too much, not enough)', 'B1 B2'), F('pre-, post-, co-, inter-', 'B2 C1'), F('Prefixes in academic words: anti-, counter-, sub-, trans-', 'C1')],
    how: 'Sort the base words under the prefix that they take. In the word formation, students write the word with its prefix: He was very [impatient] (patient). In the multiple choice, the three choices are three different words with prefixes, and only one fits the meaning. In the mistakes, the prefix is wrong (unpossible).',
    care: 'Check every word in your head with an American dictionary: unhappy but dishonest, impossible but unpopular. Do not use words where the letters only look like a prefix (uncle, reach, under).' },
  { key: 'suffix', name: 'Suffixes', of: 'words with suffixes', acts: ['match', 'form', 'abc', 'fix'],
    focus: [F('People and jobs: -er, -or, -ist', 'A2 B1'), F('Adjectives: -ful and -less', 'A2 B1 B2'), F('Adjectives: -able, -ive, -ous, -ic, -al, -y', 'B1 B2'), F('Adjectives: -ing and -ed (boring, bored)', 'A2 B1 B2'), F('Nouns: -ment, -tion, -ness', 'B1 B2'), F('Nouns: -ity, -ance, -ship, -hood', 'B2 C1'), F('Verbs: -ize, -en, -ify', 'B2 C1'), F('Adverbs: -ly', 'A2 B1')],
    how: 'In the match, match each suffix with its meaning and one example (-less = without: a useless radio). In the word formation, use many different base words. In the multiple choice, the three choices are three forms of the same word (peace, peaceful, peacefully).',
    care: 'Check the spelling of every new word (happy, happiness; decide, decision). In each sentence, only one form is possible.' },
  { key: 'family', name: 'Word families', of: 'words, from 4 or 5 families', acts: ['sort', 'form', 'abc', 'fix'],
    focus: [F('Easy families: help, helpful, helper', 'A2 B1'), F('Work: employ, employer, employment', 'B1 B2'), F('Study: educate, education, educational', 'B1 B2'), F('People and character: honest, honesty, honestly', 'B1 B2'), F('Success, decisions and change', 'B2 C1'), F('Science and technology', 'B2 C1')],
    how: 'Sort the words into verbs, nouns and adjectives. In the word formation, the base word is always the same for two or three sentences, so students write different forms of it. In the multiple choice, the three choices are three forms of one family.',
    care: 'The sentence shows clearly which form is necessary. Do not sort a word that can be a noun and also a verb (work, change).' },
  { key: 'confuse', name: 'Words that are easy to confuse', of: 'words, in pairs', acts: ['abc', 'gaps', 'text', 'fix'],
    focus: [F('say, tell, speak, talk', 'A2 B1'), F('borrow and lend, bring and take', 'A2 B1'), F('job, work, career', 'A2 B1'), F('trip, travel, journey', 'B1 B2'), F('look, see, watch', 'A2 B1'), F('remember and remind, miss and lose', 'B1 B2'), F('affect and effect, rise and raise', 'B2 C1'), F('economic and economical, historic and historical', 'B2 C1')],
    how: 'In the multiple choice, the words of a pair are always among the choices. In the mistakes, students used the other word of the pair (Can you borrow me a pen?).',
    care: 'Show only the main difference. In an exercise, only one of the two words is possible.' },
  { key: 'mistake', name: 'Common mistakes', of: 'typical mistakes', acts: ['abc', 'fix', 'text'],
    focus: [F('Verbs: explain, listen, ask, tell', 'A2 B1'), F('Words without plural: information, advice, homework', 'A2 B1'), F('Words that sound right in my language', 'B1 B2'), F('Everyday phrases: I am 25, I agree', 'A2 B1'), F('Small words: the same as, most of, near', 'B1 B2'), F('Formal emails', 'B1 B2 C1')],
    how: 'In the multiple choice, one choice is right and the others are the mistakes that learners from many countries really make (I agree. / I am agree. / I am agreed.). In the correction activity, use other mistakes, not the same ones.',
    care: 'Every wrong choice must be really wrong in American English, not only informal or British.' },
  { key: 'syn', name: 'Synonyms and shades of meaning', of: 'words', acts: ['match', 'abc', 'swap', 'sort'],
    focus: [F('Better words than very: exhausted, freezing, huge', 'B1 B2'), F('Better words than good and bad', 'A2 B1 B2'), F('Ways of looking and seeing', 'B2 C1'), F('Ways of walking', 'B2 C1'), F('Ways of speaking', 'B2 C1'), F('Formal and informal words', 'B2 C1'), F('Positive and negative: slim and skinny', 'B2 C1')],
    how: 'Replace the simple words in italics with a better one: It was _very cold_ last night. [freezing]. Sort the words by strength, tone or meaning.',
    care: 'Two synonyms are often both possible. Put a clear signal in each sentence, so that only one of them is right.' },
  { key: 'topic', name: 'Words for a topic', of: 'words', acts: ['match', 'gaps', 'abc', 'text'],
    focus: [F('Apartment and neighborhood', 'A2 B1'), F('Food and cooking', 'A2 B1'), F('Jobs and interviews', 'A2 B1 B2'), F('Personality', 'A2 B1 B2'), F('City life and transportation', 'A2 B1 B2'), F('Education', 'B1 B2 C1'), F('Technology', 'B1 B2 C1'), F('Environment', 'B1 B2 C1'), F('News and media', 'B2 C1'), F('Business and marketing', 'B2 C1')],
    how: 'Use the words together with the verbs and prepositions that go with them.', care: 'Choose words that people use together when they talk about this topic, not a long list of things.' },
  { key: 'text', name: 'Words from my reading text', of: 'words and phrases', focus: [], acts: ['match', 'gaps', 'abc', 'text'],
    how: 'In the match, use the meaning that the word has in the text. All the other sentences are new situations and not about the text.', care: 'Take only words that are really in the text. Choose words that students can use again, not names or rare words.' },
];
export const kindOf = (key: string): VocabKind => VOCAB.find(k => k.key === key) ?? VOCAB[0];
/** The ideas for this kind at this level. */
export const focusOf = (key: string, level: string): string[] => kindOf(key).focus.filter(f => f[1].split(' ').includes(level)).map(f => f[0]);
export const COUNTS = ['8', '10', '12', '15'];

const FORMAT = formatOf({
  keys: 'TITLE:, SHEET:, PART:, SAY:, CHOOSE:, QUESTIONS:, BOX:, STORY:, MATCH:, SORT:, LIST:, WRITE:, TABLE:, NOTE:, WORDS:', time: '',
  help: 'BOX: the words that students choose from in the next activity, one on each line. My website mixes them.',
  extra: 'CHOOSE: multiple choice. One sentence on each line, with three choices inside it. My website shows a gap, and a), b), c) under it.\nSORT: words that students put into groups. One group on each line: name of the group = word, word, word. My website mixes the words.\nWORDS: the word list, one word on each line: word = meaning = example sentence. Only in the last sheet, Word list.\n',
  bold: '*words* are bold: use it for the new words in the speaking questions. ~words~ are bold in a second color.',
  example: `TITLE: Weather Words
SHEET: Activities
PART: Choose the correct word
SAY: Choose a, b, or c.
CHOOSE:
Be careful! It snowed last night, and the sidewalk is {slippery | smooth | soft}.
The snow will {melt | burn | drop} tomorrow, because it will be 50 degrees.
PART: Complete the sentences
SAY: Use the words in the box. Change the form when you need to.
BOX:
slippery
melt
QUESTIONS:
Eat your ice cream before it [melts].
Drive slowly, because the road is [slippery].
PART: Correct the mistakes
SAY: One word in each sentence is wrong. Write the correct sentence.
QUESTIONS:
We had a strong rain last night. [We had heavy rain last night.]
SHEET: Speaking
PART: Partner interview
SAY: Work with a partner. Take turns asking and answering the questions.
SAY: Ask follow-up questions: Why? When did that happen? How did you feel?
LIST:
What do you do when the sidewalks are *slippery*?
PART: Write down two...
SAY: Write two answers. Then compare them with your partner.
WRITE:
Things that *melt* in the summer:
SHEET: Word list
WORDS:
slippery = wet or icy, so that you can fall easily = The steps are slippery after the rain.
melt = to become water because it is warm = The snow melts in March.` }).replace(/^RULE: .*\n/m, '');

export const vocabAsk = (a: VocabAsk): string => {
  const k = kindOf(a.kind), own = one(a.words), text = a.from.replace(/\r/g, '').trim(), best = !a.focus.trim() || a.focus === BEST, lv = LEVEL[a.level as Level] ?? LEVEL.B1, acts = a.acts.map(actOf).filter((x): x is Act => !!x), n = acts.length < 4 ? 10 : acts.length === 4 ? 8 : 6;
  return `Write a vocabulary lesson for my English class: a worksheet with activities, then speaking, and a word list.

KIND OF LESSON: ${k.name}
${k.key === 'text' ? '' : `FOCUS: ${best ? `choose the ${k.of} that are most useful for adults at this level.` : one(a.focus)}\n`}LEVEL: ${a.level}. ${lv}
NUMBER: ${a.n} ${k.of}. The students learn only these. All the other words in the lesson are easier.
${own ? `MY WORDS: these must be in the lesson: ${own}. If there are fewer than ${a.n}, add others that go well with them. If there are more, use only mine.\n` : ''}${text ? `${k.key === 'text' ? 'MY TEXT: my students have read this text. Choose the words from it' : 'MY TEXT: my students have read this text. Use words from it when they fit this lesson'}:\n"""\n${text}\n"""\n` : ''}${one(a.hard) ? `DIFFICULT FOR MY STUDENTS: ${one(a.hard)}\n` : ''}
HOW I TEACH IT
I explain the words quickly. Then students do the activities on paper, compare with a partner, and we correct them together on the TV. After that, they use the words in a speaking activity. So do not write guided discovery and no rules to find. Start directly with the first activity.

THE FIRST SHEET: ACTIVITIES
Exactly ${acts.length === 1 ? 'this activity' : `these ${acts.length} activities, in this order`}:
${acts.map((x, i) => `${i + 1}. ${x.how(n)}`).join('\n')}
${k.how}
${acts.length > 2 ? 'First make a plan: which words go in which activity? Every new word is an answer in two different activities, or in one if there are not enough sentences. If an activity does not have room for all the words, it has a different group of words than the others. ' : 'Use every new word in one or two activities. '}When a word comes back, it is in a new sentence, in a different situation, and with different words around it: first fill out a form at the doctor, later fill out an application for a job. Each activity is a little more difficult than the one before it. The sentences are not one story: they are about many different real situations (work, home, travel, friends, study, the city).
If students need one small rule for these words, write it in one NOTE of one or two sentences, in the PART where they need it, after SAY. Put _ _ around the words and examples that it talks about: _It_ and _them_ go in the middle: _turn it down_. The NOTE never gives an answer of the activity.

THE SECOND SHEET: SPEAKING
1. Partner interview: a LIST of ${Number(a.n) < 10 ? '8' : '10'} personal questions. Each question contains a different new word in bold, exactly as people use it. Never ask two questions with the same new word. They are open questions that adults enjoy, about their own life, opinions and memories, and they need more than yes or no. Do not ask about anything too private or sad.
2. Write down two...: WRITE with 5 short beginnings with other new words, for example "Animals that you think are completely harmless:". Students write two answers and compare.

THE THIRD SHEET: WORD LIST
All the new words in WORDS: word = meaning = example. The meaning is always easier than the word, and never uses the word itself. The examples are new and short.

The activities must fit on one sheet of paper, printed on both sides. The speaking fits on one page. So write exactly the number of sentences that I ask for.

HOW A GOOD LESSON LOOKS
- The students are adults from many countries who live in the United States. The sentences are interesting and grown-up, never childish. Instructions are one short sentence.
- Each sentence gives enough information to find the answer: "I need a cup of ___ coffee to wake up", and not "He likes ___ coffee".
- American English. Before you write a sentence, say it aloud. Would an American really say it like this, in this situation? No strange sentences that exist only to show the word.
- Real words only. If you are not sure that Americans use a word or phrase in this way, take another one.
- Every sentence is new. Do not use the same sentence twice in the lesson. Nothing about money problems, religion, politics or immigration.
- ${k.care}

THE ANSWERS
- When you finish, do the whole worksheet yourself as a student, line by line, before you give it to me. For each gap, try every other word of the BOX. For each choice, say the sentence with the wrong words too. If a second word is also possible in American English, change the sentence or the choice.
- Write the word in the gap exactly as it is in the sentence, with the right ending: They [called off] the game.
- A gap without a BOX needs a word in parentheses or another clear help.
- In MATCH, try every beginning with every ending. Only one combination may be possible.
- In SORT, every word belongs to one group only.
- The words in a BOX are not in the order of the questions.
- Check the spelling.

${FORMAT}

Now write the lesson.`;
};

/** The other AI reads the finished lesson again. */
export const vocabCheck = (d: GuidedDoc, title: string): string => guidedCheck(d, title, { what: 'vocabulary lesson', topic: 'Topic', format: FORMAT, look: `- a new word that comes back in almost the same situation as before
- a word or phrase that Americans do not really use like this, or that is much too easy or too difficult for the level
- a gap, a choice or a match where a second answer is also possible: try all the other words
- a choice where the wrong words are so strange that nobody would take them
- in a SORT: a word that also belongs to another group
- a meaning that is wrong, that is more difficult than the word, or that uses the word itself
- a speaking question that is too private, that has only a yes or no answer, or that does not use the new word naturally` });
/** The name of the lesson until the AI gives a better one. */
export const vocabName = (a: VocabAsk): string => a.focus.trim() && a.focus !== BEST ? `${kindOf(a.kind).name}: ${one(a.focus)}`.slice(0, 80) : kindOf(a.kind).name;
