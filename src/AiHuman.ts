// Everyday-language layer for the NEXUS assistant. People rarely type "what is a VLAN"; they type "i dont get vlans",
// "can u explain it like im 5", or "ok cool thanks". This file (1) rewrites conversational phrasing into the plain
// question the knowledge base understands, and (2) answers small talk and feelings (confused, stuck, bored, wrong answer).
// Pure functions, no DOM access.

export type HumanReply = { text: string; suggestions?: string[] };
export type Humanized = { q: string; reply?: HumanReply };

const clean = (s: string) => s.toLowerCase().replace(/['’]/g, "").replace(/[^\w\s+#./-]/g, " ").replace(/\s+/g, " ").trim();

const FACTS = [
  "The first computer \"bug\" was a real moth found stuck in a relay of the Harvard Mark II in 1947.",
  "The first website went live in 1991. Tim Berners-Lee built it at CERN to share research.",
  "Email is older than the web. Ray Tomlinson sent the first network email in 1971 and picked the @ sign.",
  "In 2008 a wrong BGP route announcement took YouTube offline for about two hours, because the internet's routing runs largely on trust.",
  "The Morris worm of 1988 was one of the first worms on the internet, and it slowed a large share of the machines connected at the time.",
  "A byte is 8 bits, and half a byte (4 bits) is called a nibble.",
  "IPv6 has 2 to the power of 128 addresses, about 340 undecillion, so every grain of sand could have its own and there would still be plenty left.",
  "IBM's 1980 hard drive, the 3380, stored about 1 GB and weighed roughly 250 kilograms.",
  "The Brain virus from 1986 is often called the first PC virus. It spread on floppy disks.",
  "In 1997 IBM's Deep Blue beat the world chess champion Garry Kasparov in a match.",
  "Atari's Pong came out in 1972 and helped start the video game industry.",
  "\"The cloud\" is just other people's computers: huge data centres full of servers that you rent over the internet.",
];
let factIdx = Math.floor(Math.random() * FACTS.length);

const START_CHIPS = ["What is cybersecurity?", "What is a VLAN?", "What is machine learning?", "Where should I start?"];
const MORE_CHIPS = ["Quiz me", "Tell me a fun fact", "What games are on this site?", "Explore the website"];

const SMALL: [RegExp, () => HumanReply][] = [
  [/^(good )?(morning|afternoon|evening)( nexus)?$/, () => ({ text: "Hello! What would you like to learn about, or look at, on the site?", suggestions: START_CHIPS })],
  [/^(good ?night|gn|night|nite|see ya|see you later|catch you later|talk later|ttyl|later|cya|take care|goodbye|bye bye|bye)( nexus)?$/, () => ({ text: "See you later. Come back any time you want to learn something." })],
  [/^(you re welcome|your welcome|no problem|np|anytime|my pleasure)$/, () => ({ text: "Glad to help. Anything else you would like to know?", suggestions: MORE_CHIPS })],
  [/^(sorry|my bad|oops|apologies|excuse me)( about that)?$/, () => ({ text: "No need to apologise. What would you like to look at?", suggestions: MORE_CHIPS })],
  [/^(great|awesome|cool|nice|perfect|excellent|amazing|sweet|wow|neat|thats cool|that is cool|thats awesome|that is awesome|thats great|got it|i see|okay i see|makes sense|that makes sense|ah okay|ahh|aha|interesting|thats interesting|that is interesting|good to know|nice one|well done|good job|great job)$/, () => ({ text: "Glad that made sense. Want to go deeper on it, test yourself with a quick question, or look at something else?", suggestions: ["Go deeper", "Quiz me", "Give me an example", "Where should I start?"] })],
  [/^(lol|lmao|haha|hahaha|hehe|rofl|funny|thats funny)$/, () => ({ text: "Ha. If you want another, I know a few jokes. Or we can get back to learning.", suggestions: ["Tell me a joke", "Quiz me", "Where should I start?"] })],
  [/^(idk|i dont know|dont know|not sure|no idea|i have no idea|hmm+|um+|uh+|i guess)$/, () => ({ text: "That is fine. Here are some easy places to start, or tell me a topic you are curious about.", suggestions: START_CHIPS })],
  [/^(im|i am|i m) (bored|stuck|lost|confused|overwhelmed)$|^i feel (lost|stuck|overwhelmed)$|^im so confused$/, () => ({ text: "No problem, we can take it one step at a time. Pick something small, and I will explain it in plain words. You can also say \"explain simply\" after any answer.", suggestions: ["What is cybersecurity?", "What is a network?", "Tell me a fun fact", "What games are on this site?"] })],
  [/^(im|i am|i m) (new|a beginner|a newbie|just starting|just getting started)( to (this|it|tech|it|cybersecurity|networking|computers|coding|programming))?$|^i know (nothing|very little|little) (about (it|this|tech|computers|networking|security))?$|^i am new$|^complete beginner$/, () => ({ text: "Welcome. A friendly order for a beginner: what a computer network is, how the internet moves data, then basic security habits. I will keep it plain and you can ask for simpler or deeper at any point.", suggestions: ["What is a network?", "What is cybersecurity?", "What is the internet?", "Learning cybersecurity"] })],
  [/^(im|i am|i m) (a )?(student|college student|learning it|studying it|studying cybersecurity|studying networking)$/, () => ({ text: "Good place to be. Tell me what you are studying and I will explain it, or try the labs and games on the site to practise.", suggestions: ["What games are on this site?", "What is a VLAN?", "Learning cybersecurity", "Quiz me"] })],
  [/^(are you|r u|you a) (a )?(real|human|person|robot|bot|ai|chatgpt|gpt|claude|alexa|siri|a machine|alive)( person| human)?$|^(are you|r u) (real|human|a person|a robot|a bot|an ai|chatgpt|alive)$/, () => ({ text: "I am NEXUS AI, a program built into this website, not a person. I answer from notes written for this site and can take you to its pages.", suggestions: ["What can you do?", "Where should I start?"] })],
  [/^(do you|can you) (have |feel )?(feelings|emotions|think|feel)( things)?$|^do you (like|enjoy) (it|this|helping|talking)$/, () => ({ text: "I do not have feelings the way a person does. I am built to be helpful, and I am happy to explain something or show you around.", suggestions: ["What can you do?", "Tell me a fun fact"] })],
  [/^(thats|that is|this is|you are|youre|you re|its|it is) (wrong|incorrect|not right|not correct|not what i asked|not helpful|useless|bad|confusing|nonsense)( answer)?$|^(that|this) (did not|didnt|does not|doesnt|doesn t|didn t) (help|work|answer( my question)?|make sense)$|^wrong( answer)?$|^no thats not what i (asked|meant)$|^not what i (asked|meant)$|^you misunderstood( me)?$/, () => ({ text: "Sorry about that. Try asking again with the topic name, for example \"What is a VLAN?\" or \"What is Firewall Siege?\". You can also pick one of these.", suggestions: ["What can you do?", "What games are on this site?", "Where should I start?"] })],
  [/^(tell me|give me|say|share|show me)( me)?( a| an| some)? (fun fact|fact|random fact|interesting fact|something interesting|something cool|something fun|something new|cool fact|trivia)$|^teach me something( new)?$|^fun fact$|^random fact$|^did you know$/, () => { factIdx = (factIdx + 1) % FACTS.length; return { text: "Here is one: " + FACTS[factIdx], suggestions: ["Tell me another fun fact", "Quiz me", "Where should I start?"] }; }],
  [/^tell me another( fun)? fact$|^another( fun)? fact$/, () => { factIdx = (factIdx + 1) % FACTS.length; return { text: FACTS[factIdx]!, suggestions: ["Tell me another fun fact", "Quiz me"] }; }],
];

// rewrite rules: [pattern, replacement]. $1.. are the captured topic text
const REWRITE: [RegExp, string][] = [
  [/^(?:(?:hey|hi|hello|yo|ok|okay|so|um|uh|well|alright|please|nexus|excuse me|quick question|one more question|another question|next question|i have a question|i got a question|question)\s+)+/, ""],
  [/^(?:i was wondering|i am wondering|im wondering|i wonder|i wanna know|i want to know|i would like to know|id like to know|i need to know|i am curious|im curious|i am trying to (?:figure out|understand|learn)|im trying to (?:figure out|understand|learn)|do you know|any idea|do you happen to know)\s*(?:about\s+|if\s+|whether\s+)?/, ""],
  [/^(?:could|can|would|will) (?:you|u)(?: please)? tell me\s*/, "tell me "],
  [/^tell me (?=(?:what|how|why|when|where|who|which)\b)/, ""],
  [/^(?:can|could|would|will) (?:you|u) (?:please )?(?:explain|describe|teach me|show me|walk me through|help me understand)\s+(.+)$/, "explain $1"],
  [/^(?:i )?(?:need|want) (?:you )?to (?:explain|teach me|help me understand)\s+(.+)$/, "explain $1"],
  [/^what (?:does|do) (.+) mean$/, "what is $1"],
  [/^what do you mean by (.+)$/, "what is $1"],
  [/^what s the meaning of (.+)$|^whats the meaning of (.+)$|^meaning of (.+)$|^definition of (.+)$|^define (.+)$|^(.+) definition$|^(.+) meaning$/, "what is $1$2$3$4$5$6$7"],
  [/^what (an?|the) (.+?) (?:is|are)$/, "what is $1 $2"],
  [/^what (?!is |are |does |do |can |was |were |if |kind |type |should |would |happens )(.+?) (?:is|are)$/, "what is $1"],
  [/^(?:what is|whats|what s) (.+?) (?:used for|for|good for|the point of)$|^what is the point of (.+)$|^whats the point of (.+)$|^why (?:do|would|should) (?:i|we|people|anyone) (?:need|use|care about|bother with|want) (.+)$|^why is (.+) (?:important|useful|needed|a thing)$|^when (?:would|should) i use (.+)$|^what is the purpose of (.+)$/, "what is $1$2$3$4$5"],
  [/^(?:i )?(?:dont|do not|cant|cannot|still dont|really dont) (?:get|understand|follow|grasp|see) (?!it$|this$|that$)(.+)$/, "explain $1 simply"],
  [/^(?:im|i am|i m) (?:confused|lost|stuck|unsure) (?:about|on|with|by)\s+(.+)$|^(.+) (?:is|are) (?:confusing|hard to understand|too hard|too complicated|too complex)$|^help me understand (.+)$/, "explain $1$2$3 simply"],
  [/^(?:eli5|eli 5|explain like im 5|explain like im five)\s+(.+)$/, "explain $1 simply"],
  [/^(?:explain|describe|tell me about|what is|whats|what are)\s+(.+?)\s+(?:like im 5|like im five|like im a kid|like a kid|like a child|to a beginner|for beginners|for a beginner|in simple terms|in simple words|in plain english|in plain words|in layman s terms|in laymans terms|simply|in a simple way|the easy way|super simple)$/, "explain $1 simply"],
  [/^(?:simple|simpler|easy|basic|beginner) (?:explanation|version|summary|answer|overview) (?:of|for|on) (.+)$/, "explain $1 simply"],
  [/^(?:break|boil) (?:down|it down) (.+)$/, "explain $1"],
  [/^(?:teach me|show me) (?:about |how )?(.+)$/, "explain $1"],
  [/^(?:i )?(?:want|need|would like) (?:to learn|to know more) (?:about )?(.+)$|^help me (?:learn|study) (.+)$|^i want to study (.+)$/, "explain $1$2$3"],
  [/^(?:what s|whats|what is) (?:the )?(?:best|a good|an easy|the easiest|the fastest) way to learn (.+)$|^how (?:do|can|should) i (?:learn|study|get good at|get better at|start learning|get started (?:with|in)) (.+)$/, "how to learn $1$2"],
  [/^(?:how (?:do|can|would|should) i|how to|how can i|what do i need to) (?:get into|break into|start a career in|start in|work in) (.+)$/, "career in $1"],
  [/^(?:is|are) (.+) (?:worth it|worth learning|a good career|a good job|a good field|in demand)$/, "career in $1"],
];

const CONFUSED_CTX = /^(?:i )?(?:dont|do not|still dont|really dont|cant) (?:get|understand|follow|grasp) (?:it|this|that)(?: at all| yet| still)?$|^(?:im|i am|i m) (?:still )?(?:confused|lost)$|^(?:that|this|it) (?:is|was|s) (?:confusing|too (?:hard|complicated|complex|technical|long|much))$|^(?:too|so) (?:complicated|complex|technical|confusing|long)$|^huh$|^what\??$|^wdym$|^i dont (?:get|understand)$|^(?:simpler|easier|dumber|plainer)(?: please)?$|^(?:make it|say it|put it) (?:simpler|easier|simple|in plain (?:english|words)|in simple (?:words|terms))(?: please)?$|^(?:dumb|break) it down$|^dumb it down(?: please)?$|^(?:can you|could you|can u)? ?(?:simplify|rephrase|reword|say that (?:again|differently|simpler))(?: that| it)?(?: please)?$|^(?:explain|say) (?:that|it) (?:again|differently|simply|better)$|^(?:one more time|again please|say again|repeat that)$|^eli5$|^explain like im (?:5|five)$/;
const DEEPER_CTX = /^(?:more (?:technical|detail|details|depth|advanced)|in (?:more )?(?:depth|detail)|deep dive|go (?:more )?technical|advanced(?: version)?|expert (?:level|version|explanation)|technical (?:version|details|explanation)|i know (?:the )?basics|i know this already|too (?:simple|basic|easy)|tell me the technical (?:details|version))$/;
const EXAMPLE_CTX = /^(?:example|an example|some examples?|examples?|for example|for instance|show me an example|can i see an example|real world example|real life example|give me examples?|any examples?|such as|like what|like\??|such as\??)(?: please)?$/;

export function humanize(raw: string, hasContext: boolean): Humanized {
  let q = clean(raw);
  if (!q) return { q };
  // small talk and feelings
  for (const [re, make] of SMALL) if (re.test(q)) return { q, reply: make() };
  // follow-ups that only make sense after an answer
  if (hasContext) {
    if (CONFUSED_CTX.test(q)) return { q: "explain simply" };
    if (DEEPER_CTX.test(q)) return { q: "go deeper" };
    if (EXAMPLE_CTX.test(q)) return { q: "give me an example" };
  }
  // conversational phrasing into plain questions
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const [re, to] of REWRITE) {
      if (!re.test(q)) continue;
      const out = q.replace(re, to).replace(/\s+/g, " ").trim();
      if (out && out !== q) { q = out; changed = true; }
    }
    if (!changed) break;
  }
  return { q };
}
