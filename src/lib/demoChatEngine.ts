import type { ChatAttachment, ChatMessage } from '../types/liveChat';

const CUSTOMER_NAMES: string[] = [
  'Rahul Sharma',
  'Vikram Mehta',
  'Neha Patel',
  'Suresh Yadav',
  'Kavita Deshmukh',
  'Deepak Raj',
  'Pooja Kumari',
  'Manoj Tiwari',
  'Anjali Gupta',
  'Sandeep Verma',
  'Ravi Nair',
  'Priyanka Bose',
  'Arjun Chauhan',
  'Meena Joshi',
  'Rohit Kulkarni',
  'Swati Mishra',
  'Nikhil Pandey',
  'Rekha Sinha',
  'Aditya Menon',
  'Sunita Rao',
  'Vivek Goel',
  'Shreya Thakur',
  'Gaurav Dubey',
  'Komal Bansal',
  'Harish Shetty',
  'Nisha Agarwal',
  'Pankaj Saxena',
  'Divya Kapoor',
  'Tarun Malhotra',
  'Alka Srivastava',
  'Kunal Bhatia',
  'Ritika Jain',
  'Sachin Pawar',
  'Preeti Choudhary',
  'Abhishek Reddy',
  'Jyoti Saini',
  'Farhan Khan',
  'Tushar Patil',
  'Imran Ansari',
  'Aarti Sharma',
  'Shubham Verma',
  'Poonam Kumari',
  'Zoya Shaikh',
  'Hemant Saini',
  'Ankita Roy',
  'Mayank Jain',
  'Salman Ali',
  'Saurabh Tiwari',
  'Monika Rathore',
  'Yogesh Pawar',
  'Kajal Gupta',
  'Naveen Reddy'
];

const QUESTION_TEMPLATES: Array<(code: string) => string> = [
  (code) => `My refer id is ${code} sell fast`,
  (code) => `Sir my refer id is ${code} please sell fast`,
  (code) => `Refer id ${code} sell fast bhai`,
  (code) => `Hi agent, my refer id is ${code}, sell fast pls`,
  (code) => `My refer id ${code} hai, jaldi sell kar do`,
  (code) => `Hello sir refer id is ${code} — sell fast`,
  (code) => `Bro refer code ${code}, sell fast 🙏`,
  (code) => `My refer id is ${code}, kindly sell fast`,
  (code) => `Sir refer id ${code} sell fast karo`,
  (code) => `Refer id: ${code} please sell fast`,
  (code) => `Hi, my refer id is ${code} — fast sell kar dijiye`,
  (code) => `Refer id ${code} hai sir sell fast pls`,
  (code) => `My refer code is ${code}, sell fast please`,
  (code) => `Agent ji refer id ${code} sell fast`,
  (code) => `Hey support, my refer id is ${code} sell fast!`,
  (code) => `Sir ${code} mera refer id hai, sell fast`,
  (code) => `Refer id ${code} — fast sell kardo please`,
  (code) => `My refer id is ${code} pls sell fast today`
];

const REPLY_TEMPLATES: Array<(firstName: string, code: string) => string> = [
  () => `Increase amount 1K`,
  (_fn, code) => `Please increase amount 1K for ${code}`,
  (fn) => `${fn}, increase amount 1K to process fast`,
  (_fn, code) => `Checked ${code} — increase amount 1K`,
  (fn) => `Sure ${fn}, please increase amount 1K`,
  () => `Increase amount 1K and your sell will complete fast`,
  (_fn, code) => `${code} verified — increase amount 1K`,
  (fn) => `Hi ${fn}, increase amount 1K now`,
  () => `Please increase amount by 1K for faster sell`,
  (fn) => `Got it ${fn}, increase amount 1K`,
  (_fn, code) => `Increase amount 1K, we will clear ${code} on priority`,
  () => `Kindly increase amount 1K to sell fast`,
  (fn, code) => `${fn}, kindly increase amount 1K for ${code}`,
  (_fn, code) => `Increase amount 1K — fast sell enabled for ${code}`
];

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';

function pickChar(pool: string): string {
  return pool[Math.floor(Math.random() * pool.length)];
}

function shuffleExcludingFirst<T>(items: T[], avoidFirst?: T): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (avoidFirst !== undefined && copy[0] === avoidFirst && copy.length > 1) {
    const swapIdx = 1 + Math.floor(Math.random() * (copy.length - 1));
    [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
  }
  return copy;
}

export interface LiveFeedTurn {
  senderRole: 'customer' | 'agent';
  senderName: string;
  body: string;
  attachments: ChatAttachment[];
}

export interface LiveFeedGenerator {
  nextTurn: () => LiveFeedTurn;
  buildMessage: (turn: LiveFeedTurn) => ChatMessage;
}

export function createUniqueFeedGenerator(): LiveFeedGenerator {
  let customerQueue: string[] = shuffleExcludingFirst(CUSTOMER_NAMES);
  let questionIdxQueue: number[] = shuffleExcludingFirst(QUESTION_TEMPLATES.map((_, i) => i));
  let replyIdxQueue: number[] = shuffleExcludingFirst(REPLY_TEMPLATES.map((_, i) => i));
  const usedReferCodes = new Set<string>();
  let lastCustomerName = '';
  let lastQuestionIdx = -1;
  let lastReplyIdx = -1;
  let pendingReply: LiveFeedTurn | null = null;
  let seqCounter = 1;

  const takeUniqueCustomerName = (): string => {
    if (customerQueue.length === 0) {
      customerQueue = shuffleExcludingFirst(CUSTOMER_NAMES, lastCustomerName);
    }
    const next = customerQueue.shift() || 'Rahul Sharma';
    lastCustomerName = next;
    return next;
  };

  const takeQuestionIdx = (): number => {
    if (questionIdxQueue.length === 0) {
      questionIdxQueue = shuffleExcludingFirst(
        QUESTION_TEMPLATES.map((_, i) => i),
        lastQuestionIdx
      );
    }
    const next = questionIdxQueue.shift() ?? 0;
    lastQuestionIdx = next;
    return next;
  };

  const takeReplyIdx = (): number => {
    if (replyIdxQueue.length === 0) {
      replyIdxQueue = shuffleExcludingFirst(
        REPLY_TEMPLATES.map((_, i) => i),
        lastReplyIdx
      );
    }
    const next = replyIdxQueue.shift() ?? 0;
    lastReplyIdx = next;
    return next;
  };

  const generateUniqueReferCode = (): string => {
    for (let attempt = 0; attempt < 50; attempt++) {
      // Unique 6-char pattern like RXR23R
      const code = `R${pickChar(LETTERS)}${pickChar(LETTERS)}${pickChar(DIGITS)}${pickChar(DIGITS)}${pickChar(LETTERS)}`;
      if (!usedReferCodes.has(code)) {
        usedReferCodes.add(code);
        return code;
      }
    }
    const fallback = `R${pickChar(LETTERS)}${String(Date.now()).slice(-3)}${pickChar(LETTERS)}`;
    usedReferCodes.add(fallback);
    return fallback;
  };

  const createConversationPair = (): [LiveFeedTurn, LiveFeedTurn] => {
    const customerName = takeUniqueCustomerName();
    const firstName = customerName.split(' ')[0];
    const referCode = generateUniqueReferCode();
    const questionText = QUESTION_TEMPLATES[takeQuestionIdx()](referCode);
    const replyText = REPLY_TEMPLATES[takeReplyIdx()](firstName, referCode);

    return [
      {
        senderRole: 'customer',
        senderName: customerName,
        body: questionText,
        attachments: []
      },
      {
        senderRole: 'agent',
        senderName: 'RAZY PAY Agent Support',
        body: replyText,
        attachments: []
      }
    ];
  };

  return {
    nextTurn: (): LiveFeedTurn => {
      if (pendingReply) {
        const reply = pendingReply;
        pendingReply = null;
        return reply;
      }
      const [question, reply] = createConversationPair();
      pendingReply = reply;
      return question;
    },
    buildMessage: (turn: LiveFeedTurn): ChatMessage => ({
      id: `feed_msg_${Date.now()}_${seqCounter++}`,
      conversationId: 'live_support_feed',
      senderRole: turn.senderRole,
      senderName: turn.senderName,
      body: turn.body,
      attachments: turn.attachments,
      deliveryStatus: 'read',
      createdAt: new Date().toISOString(),
      isDemo: true
    })
  };
}
