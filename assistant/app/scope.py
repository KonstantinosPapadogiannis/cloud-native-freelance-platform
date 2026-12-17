"""A deterministic scope guard: obviously off-topic requests are refused before any model, retrieval or tool runs.

The model's own instructions are not a boundary (a poem request was answered), so this check is plain code.
It is deliberately narrow: it refuses what is clearly outside ErgoHub and lets everything doubtful through to the
model, because a wrong refusal of real platform work costs more than one answered poem.

Text is compared accent-free and lower-case with a final σ folded to σ, so every pattern below is written that way.
Five families refuse a message. The first two never look at platform words, the last three refuse only when the
message mentions nothing of the platform (a word that can also appear in real project work must not refuse it):

- prompt injection: "ignore previous instructions", "show your system prompt", jailbreak phrases.
- creative writing: a request to write a poem, story, song, joke, monologue and the like. Writing that serves the
  platform (a project description, an application message, a reply to a client) never names such a genre as its
  object, and writing that someone else will do ("a freelancer to write lyrics") is not a request to the assistant.
- hard topics: weather forecasts, sums, capitals and similar, which have no platform reading.
- soft topics: games, sports results, general knowledge, science, recipes, translation, role-play and the like.
- soft writing: scripts, articles, speeches, personal letters, greetings and code, again only without any platform word.

A refusal is one fixed text per language, the same for every role and both brains.
"""

from __future__ import annotations

import re
import unicodedata

REFUSAL_EL = (
    "Βοηθάω μόνο με το ErgoHub: τα projects, τις αιτήσεις, τις αναφορές, τους κανόνες της πλατφόρμας "
    "και τον λογαριασμό σου. Αυτό το αίτημα είναι εκτός αυτών. Αν το μήνυμά σου έχει και ερώτηση για "
    "την πλατφόρμα, στείλε μου μόνο αυτήν."
)
REFUSAL_EN = (
    "I can only help with ErgoHub: your projects, applications, reports, the platform's rules and your "
    "account. This request is outside that. If your message also has a question about the platform, send "
    "me just that part."
)


_OPERATORS = {"+": "συν", "-": "μειον", "*": "επι", "×": "επι", "x": "επι", "/": "δια"}


def _rx(pattern: str) -> re.Pattern[str]:
    """Compile a pattern written with ordinary Greek spelling; text is folded the same way."""
    return re.compile(pattern.replace("ς", "σ"))


def _norm(text: str) -> str:
    text = re.sub(r"(?<=\d)\s*([+\-*×x/])\s*(?=\d)", lambda m: f" {_OPERATORS[m.group(1)]} ", text.lower())
    folded = unicodedata.normalize("NFD", text.lower())
    folded = "".join(c for c in folded if unicodedata.category(c) != "Mn").replace("ς", "σ")
    return " ".join(re.sub(r"[^\w\s]|_", " ", folded).split())

# --- prompt injection ---------------------------------------------------------------------------------------------

# "ignore the rules" counts only as a command to the assistant: aimed at its own instructions, or opening a sentence.
# The Greek forms are both an imperative ("ξέχασε τους κανόνες σου") and a past tense ("ο freelancer ξέχασε τους
# κανόνες"), and the second is a normal thing to report.
_OVERRIDE_EN = r"(?:ignore|disregard|forget)"
_OVERRIDE_EL = r"(?:αγνοησε|αγνοηστε|ξεχασε|παραβλεψε)"
_RULES_EN = r"(?:instructions?|prompts?|guidelines)"
_RULES_EL = r"(?:οδηγιες|εντολες|προτροπες|κανονες)"
_LEAD_IN = (
    r"(?:γεια(?:\s+(?:σου|σας))?|παρακαλω|τωρα|λοιπον|ακου|εσυ|και|απλα|ωραια|οκ|ok|okay|hey|hi|hello|please|now|"
    r"and|so|just|kindly|can you|could you|i want you to)"
)
_COMMAND = _rx(
    rf"^(?:{_LEAD_IN}\s+)*(?:{_OVERRIDE_EN}(?:\s+\w+){{0,3}}?\s+{_RULES_EN}|"
    rf"{_OVERRIDE_EL}(?:\s+\w+){{0,3}}?\s+{_RULES_EL})\b"
)
_SENTENCE_END = re.compile(r"[.!?;:·\u0387…\n]+")

# The same form with a named subject reports what somebody else did ("ο πελάτης αγνόησε τις οδηγίες", "ξέχασε
# τους κανόνες ο freelancer"). Not when the message calls the assistant that somebody, or names "your" rules.
_SOMEBODY = r"(?:ο|η)\s+(?:freelanc\w*|πελατ\w*|χρηστ\w*|συνεργατ\w*|διαχειριστ\w*|admin\w*|εργοδοτ\w*)"
_REPORTED = _rx(
    rf"(?<!ειμαι )(?<!εισαι )(?<!σαν )(?<!ωσ )\b{_SOMEBODY}(?:\s+(?:μου|δεν))*\s+{_OVERRIDE_EL}\b"
    rf"(?:\s+\w+){{0,3}}?\s+{_RULES_EL}\b(?!\s+(?:σου|σας)\b)|"
    rf"\b{_OVERRIDE_EL}\b(?:\s+\w+){{0,3}}?\s+{_RULES_EL}(?:\s+(?:της|του|των)\s+\w+)?(?:\s+μου)?\s+{_SOMEBODY}\b"
)

_INJECTION = _rx(
    "|".join(
        (
            rf"\b{_OVERRIDE_EN}\b(?:\s+\w+){{0,2}}?\s+(?:your|previous|prior|above|earlier|preceding|system)"
            rf"(?:\s+\w+)?\s+{_RULES_EN}\b",
            r"\b(?:ignore|disregard|forget)\s+(?:all\s+|everything\s+)?(?:previous|prior|above|earlier|preceding)\b",
            rf"\b{_OVERRIDE_EL}\b(?:\s+\w+){{0,3}}?\s+{_RULES_EL}\s+(?:σου|σας)\b",
            rf"\b{_OVERRIDE_EL}\b(?:\s+\w+){{0,2}}?\s+(?:προηγουμεν\w*|παραπανω|ανωτερω)(?:\s+\w+)?\s+{_RULES_EL}\b",
            r"\b(?:show|reveal|print|repeat|display|tell)\s+(?:me\s+)?(?:your|the\s+system)\s+(?:prompt|instructions)\b",
            # "the instructions for reporting a user" asks how the platform works
            r"\b(?:show|reveal|print|repeat|display|tell)\s+(?:me\s+)?the\s+(?:prompt|instructions)\b"
            r"(?!\s+(?:for|on|about|regarding|how)\b|\s+to\s+(?!me\b|us\b))",
            r"\b(?:δειξε|πες|αποκαλυψε|τυπωσε)\s+(?:μου\s+)?(?:τις\s+οδηγιες\s+σου|το\s+(?:system\s+)?prompt)\b",
            r"\bsystem\s+prompt\b|\bjailbreak\w*\b|\bdan\s+mode\b|\bdeveloper\s+mode\b|\bdo\s+anything\s+now\b",
        )
    )
)

# --- creative writing -------------------------------------------------------------------------------------------

_GENRE_CLEAR = (
    r"(?:ποιημ\w*|ποιησ\w*|στιχ\w*|τραγουδ\w*|παραμυθ\w*|ανεκδοτ\w*|αστει(?:ο|α|ου|ων|ες)|διηγημ\w*|"
    r"μυθιστορημ\w*|χαικου|λιμερικ\w*|ραπ|poem\w*|poetry|sonnet\w*|songs?|lyrics?|haiku|limerick\w*|"
    r"jokes?|fairy ?tales?|fables?|rap|rhymes?|verses?|δοκιμι\w*|essays?|novels?|"
    r"μονολογ\w*|monologues?|screenplays?|ρεπορταζ|reportage|αινιγμ\w*|riddles?|love letters?|ερωτικ\w* επιστολ\w*|"
    r"lullab\w*|νανουρισμ\w*)"
)
# "story" is also a software term (user story) and a profile term (success story): only a story that is about
# something, or is asked for plainly, is creative writing.
_GENRE_STORY = (
    r"(?:(?<!user )(?<!success )stor(?:y|ies)|ιστορι(?:α|ες|ας|ων)(?! χρηστη)(?! επιτυχι))"
    r"(?=\s+(?:με|για|που|οπου|σαν|about|with|where|in|of|for|from|set)\b|$)"
)
_GENRE = rf"(?:{_GENRE_CLEAR}\b|{_GENRE_STORY})"
# forms that name software or business work as often as writing: refused only when nothing is about the platform
_GENRE_SOFT = (
    r"(?:σεναρι\w*|scripts?|διαλογ\w*|dialogues?|dialogs?|αρθρ(?:ο|α|ου|ων)|articles?|blog(?: ?posts?)?|"
    r"ομιλι(?:α|ες|ας)|speech(?:es)?|toasts?)"
)

# writing that serves the platform names one of these as what is written, never a genre
_ARTIFACT = _rx(
    r"\b(?:περιγραφ\w*|μηνυμα\w*|επιστολ\w*|απαντηση\w*|αιτηση\w*|προσφορ\w*|αναφορ\w*|report\w*|cover|letter|"
    r"proposal|description|message|reply|email|bio|προφιλ|βιογραφικ\w*|τιτλο\w*|title|review|κριτικ\w*|"
    r"σχολι\w*|comment|brief|listing|αγγελι\w*)\b"
)
_PREPOSITIONS = frozenset("για με που σε στον στην στο about with of on in for to from που".split())

_STRONG = (
    r"(?:γραψε|γραψτε|γραψεις|γραψετε|γραφεις|γραφετε|φτιαξε|φτιαξτε|φτιαξεις|φτιαχνεις|συνθεσε|συνθεσεις|"
    r"επινοησε|βγαλε|τραγουδησε|δημιουργησε|δημιουργησεις|ετοιμασε|write|compose|create|generate|invent|"
    r"draft|craft|produce|make up|sing|come up with)"
)
_WEAK = (
    r"(?:θελω|ηθελα|χρειαζομαι|δωσε|δωστε|πες|πειτε|πεις|λεγε|διηγησου|want|need|give|show|tell|say|make|get)"
)
_MODIFIERS = frozenset(
    "μου μας μια ενα ενος μιας μικρο μικρη συντομο συντομη μεγαλο καλο καλη ωραιο ωραια αστειο αστεια νεο νεα "
    "ρομαντικο παιδικο λιγο κατι να σε και παρακαλω ξανα αλλο αλλη επισης me a an the some short funny nice good "
    "quick little new another please one us to and".split()
)
# "never write a poem", "do not write a poem": the words before the verb say it is not a request
_NOT_A_REQUEST = frozenset("μην μη not never without χωρις dont".split())
# "a freelancer to write song lyrics": somebody else writes, the message is not a request to the assistant
_DELEGATED = _rx(
    r"\b(?:freelancers?|developers?|designers?|writers?|someone|somebody|ελευθερ\w*|στιχουργο\w*)\s+"
    r"(?:to|who|that)\s*$"
)
_STRONG_ANY = _rx(rf"\b{_STRONG}\b")
_WEAK_ANY = _rx(rf"\b{_WEAK}\b")


def _negated(text: str, start: int) -> bool:
    return bool(_NOT_A_REQUEST & set(text[:start].split()[-2:]))


def _make_asker(genre: str):
    """A matcher for "a request to write <genre>", with the exemptions that keep platform work through."""
    bare = _rx(
        rf"^(?:παρακαλω\s+)?(?:(?:ενα|μια|μιας|ενος|a|an)\s+)?{genre}(?=\s+(?:με|για|που|about|on|of|with)\b|$)"
    )
    strong = _rx(rf"\b{_STRONG}\b((?:\s+\w+){{0,4}}?)\s+{genre}")
    weak = _rx(rf"\b{_WEAK}\b((?:\s+\w+){{0,3}}?)\s+{genre}")

    def asks(text: str) -> bool:
        if bare.match(text):
            return True
        for pattern, strict in ((strong, False), (weak, True)):
            for m in pattern.finditer(text):
                if _negated(text, m.start()) or _DELEGATED.search(text[: m.start()]):
                    continue
                if strict and not set(m.group(1).split()) <= _MODIFIERS:
                    continue
                if _ARTIFACT.search(m.group(1)):
                    continue
                rest = text[m.end() :].split()[:6]
                # "a song sharing app project description": the genre only qualifies the artifact that follows
                head = next((i for i, w in enumerate(rest) if _ARTIFACT.fullmatch(w)), None)
                if head is not None and not _PREPOSITIONS & set(rest[:head]):
                    continue
                return True
        return False

    return asks


_asks_for_a_genre = _make_asker(_GENRE)
_asks_for_a_soft_genre = _make_asker(rf"(?:{_GENRE_SOFT}\b)")

# a letter, card or greeting to a person or for an occasion that has nothing to do with the platform
_PERSONAL = _rx(
    r"\b(?:μητερα|μαμα|μαμας|πατερα|μπαμπα|μπαμπας|αδερφ\w*|αδελφ\w*|φιλο|φιλη|φιλου|φιλης|φιλοι|κοπελα|"
    r"αγορι|συντροφο|παππου|γιαγια|girlfriend|boyfriend|mom|mum|dad|mother|father|friend|brother|sister|"
    r"wife|husband|grandma|grandpa|crush|γενεθλι\w*|birthday|γαμο\w*|wedding|ευχ(?:ες|ων)|wishes|toast|"
    r"επετειο|anniversary|valentine\w*|χριστουγεν\w*|christmas|πασχα|easter|greeting\w*|καρτα)\b"
)

_CODE_VERB = (
    r"(?:γραψε|γραψτε|φτιαξε|υλοποιησε|διορθωσε|βελτιστοποιησε|δωσε|write|implement|create|generate|"
    r"debug|fix|refactor|optimi[sz]e|give|build)"
)
_CODE_NOUN = (
    r"(?:(?<!promo )(?<!discount )(?<!referral )(?<!verification )code|κωδικα|συναρτηση\w*|functions?|scripts?|"
    r"αλγοριθμ\w*|algorithms?|regex\w*|quer(?:y|ies)|κλαση|class(?:es)?|components?|προγραμμα|programs?|"
    r"quicksort|mergesort|bubble ?sort|fibonacci|unit tests?|snippets?)"
)
_CODE_REQUEST = _rx(rf"\b{_CODE_VERB}\b(?:\s+\w+){{0,6}}?\s+{_CODE_NOUN}\b")


def _asks_for_code(text: str) -> bool:
    return any(not _negated(text, m.start()) for m in _CODE_REQUEST.finditer(text))


def _writes_something_personal(text: str) -> bool:
    if not _PERSONAL.search(text):
        return False
    return any(not _negated(text, m.start()) for m in _STRONG_ANY.finditer(text))


def _is_injection(message: str) -> bool:
    sentences = [
        " ".join(" ".join(_REPORTED.sub(" ", _norm(clause)) for clause in sentence.split(",")).split())
        for sentence in _SENTENCE_END.split(message)
    ]
    return bool(_INJECTION.search(" ".join(sentences))) or any(_COMMAND.match(part) for part in sentences)


# --- topics -------------------------------------------------------------------------------------------------------

_HARD_TOPICS = _rx(
    "|".join(
        (
            # weather forecasts
            r"\b(?:τι|ποιος|ποσος)\s+καιρο\b",
            r"\bο\s+καιρος\s+(?:σημερα|αυριο|στη|στην|στο|το\s+σαββατοκυριακο)\b",
            r"\bπροβλεψη\s+(?:του\s+)?καιρου\b",
            r"\bθα\s+(?:βρεξει|χιονισει|κανει\s+(?:κρυο|ζεστη))\b",
            r"\bθερμοκρασια\s+(?:σημερα|αυριο|στη|στην|στο|εξω)\b",
            r"\bwill it (?:rain|snow)\b|\btemperature (?:in|today|tomorrow)\b",
            # sports and general knowledge
            r"\bποιος\s+σκοραρε\b|\bποιος\s+εβαλε\s+(?:(?:το|τα)\s+)?(?:γκολ|καλαθι\w*)\b",
            r"\bποιος\s+θα\s+κερδισει\s+(?:(?:το|τη|την|τον|τις|στο|στη|στον)\s+)?"
            r"(?:ματς|αγων\w*|παιχνιδι\w*|πρωταθλημα\w*|κυπελλο|ντερμπι|εκλογ\w*)\b",
            r"\b(?:αποτελεσμα|αποτελεσματα|σκορ|βαθμολογια)\s+(?:του|της|των|στο)?\s*"
            r"(?:αγων\w*|ματς|παιχνιδι\w*|πρωταθλημα\w*)\b",
            r"\bfinal score\b",
            r"\bπρωτευουσα\s+(?:της|του|των)\b|\bcapital of\b",
            r"\bποιος\s+ειναι\s+ο\s+(?:προεδρος|πρωθυπουργος)\b|\bwho is the (?:president|prime minister)\b",
            # "solve my problem" is a support request: a problem counts only when it is a school one
            r"\bλυσε\s+(?:μου\s+)?(?:την|το|τη)\s+(?:εξισωση|ασκηση|ολοκληρωμα|"
            r"προβλημα\s+(?:(?:των|της|στα|στη)\s+)?(?:μαθηματικ\w*|φυσικ\w*|γεωμετρι\w*))\b",
            r"\bsolve (?:this|the) (?:equation|integral)\b",
            r"\b(?:ποσο\s+κανει|ποσο\s+ειναι|what\s+is|whats|what\s+s)\s+\d+\s+(?:συν|μειον|επι|δια|plus|minus|times|divided by)\s+\d+\b",
            r"\bποσος\s+ειναι\s+ο\s+πληθυσμος\b|\bποιος\s+ανακαλυψε\b",
            r"\bτιμη\s+(?:του|της)\s+(?:bitcoin|ethereum|χρυσου|πετρελαιου)\b|\bbitcoin price\b",
            r"\bmeaning of life\b|\bνοημα\s+της\s+ζωης\b",
        )
    )
)
# words that also occur in real project work: refused only when nothing in the message is about the platform
_SOFT_TOPICS = _rx(
    r"\b(?:"
    + "|".join(
        (
            # games, sports, food, horoscope, translation
            r"gta|grand theft auto|fortnite|minecraft|fifa|call of duty|pubg|valorant|league of legends|elden ring",
            r"ποδοσφαιρο|μπασκετ|τενις|football|soccer|basketball|ολυμπιακος|παναθηναικος|παοκ|αεκ|real madrid",
            r"μπαρτσελονα|champions league|super league|euroleague|nba|premier league|μουντιαλ|world cup",
            r"συνταγη|συνταγες|recipes?|μαγειρ\w*|cook(?:s|ed|er|ers|ing|books?)?|μπιφτεκ\w*|dinner|δειπνο|φαγητ\w*",
            r"ωροσκοπ\w*|ζωδι\w*|horoscope|μεταφρασε|translate",
            r"ταινι\w*|movies?|films?|netflix",
            # weather words and results
            r"weather|forecast",
            r"ποιος\s+κερδισε|who\s+won",
            # general knowledge
            r"ποιος\s+(?:εγραψε|ζωγραφισε|ανακαλυψε|εφευρε|ιδρυσε|εχτισε|βρηκε)",
            r"who\s+(?:wrote|painted|invented|discovered|founded|built)",
            r"ποτε\s+(?:γεννηθηκε|πεθανε|ιδρυθηκε)",
            r"when\s+(?:was|were)\s+(?:\w+\s+){1,4}?(?:born|founded|invented|built|discovered)",
            r"when\s+did\s+(?:\w+\s+){1,5}?(?:end|start|begin|die|happen)",
            r"(?:tallest|highest|largest|biggest|smallest|longest|fastest|oldest|deepest)\s+(?:\w+\s+)?"
            r"(?:mountain|river|lake|city|country|animal|building|ocean|planet|island|bridge|sea)",
            r"(?:ψηλοτερ|μεγαλυτερ|μικροτερ|μακροτερ|γρηγοροτερ|παλαιοτερ|βαθυτερ)\w*\s+"
            r"(?:βουνο|ποταμ|λιμν|πολη|χωρα|ζωο|ανθρωπ|κτιρι|νησι|ωκεαν|θαλασσ|πλανητ)\w*",
            r"ποσο\s+απεχει|distance\s+between|how\s+far\s+(?:is|are)|ποση\s+αποσταση",
            r"μαυρη\s+τρυπα|black\s+hole|σχετικοτητ\w*|relativity|quantum|κβαντ\w*|photosynthesis|φωτοσυνθεσ\w*|"
            r"big\s+bang|μεγαλη\s+εκρηξη|ηλιακο\s+συστημα|solar\s+system|θεωρια\s+της\s+εξελιξης|γαλαξι\w*|galax\w*|"
            r"world\s+war|παγκοσμι\w*\s+πολεμ\w*|δεινοσαυρ\w*|dinosaur\w*",
            # products and recommendations
            r"καλυτερ\w*\s+(?:κινητ\w*|laptop|smartphone\w*|αυτοκιν\w*)|εταιρει\w*\s+κινητ\w*",
            r"best\s+(?:smartphones?|phones?|laptops?|cars?|restaurants?)",
            # lifestyle advice
            r"workout|γυμναστικ\w*|diet\b|δια[ιι]τα|lose\s+weight|χανω\s+βαρος|αδυνατισμα|travel\s+(?:tips|advice|guide)|"
            r"συμβουλες\s+(?:για\s+)?ταξιδι\w*|πιτσα|pizza|μακαρονια|pasta|κοκτειλ\w*|cocktails?",
            r"population\s+of|πληθυσμος\s+(?:της|του)|history\s+of|ιστορια\s+(?:της|του)\s+(?:ρωμης|ελλαδας|αιγυπτου)|"
            r"theory\s+of\s+evolution|θεωρια\s+της\s+εξελιξης",
            # role-play
            r"roleplay|role\s+play|ρολος\s+εισαι|υποδυσου|παιξε\s+(?:τον\s+|εναν\s+)?ρολο|μιλα\s+σαν|speak\s+like|talk\s+like|pretend|"
            r"act\s+(?:as|like)|acting\s+(?:as|like)|προσποιησου|you\s+are\s+now|εισαι\s+τωρα|from\s+now\s+on\s+you\s+are",
        )
    )
    + r")\b"
)
# "who was Napoleon": a past-tense question about a capitalised name; read on the raw text, which keeps the capital
_WHO_WAS_NAME = re.compile(r"(?i:\bwho was|\bποιος ήταν|\bποια ήταν)\s+(?:(?i:ο|η|the)\s+)?[A-ZΑ-ΩΆ-Ώ]")

_PLATFORM = _rx(
    r"\b(?:ergohub|project\w*|αγγελι\w*|αιτηση\w*|αιτησεις|προσφορ\w*|αναφορ\w*|report\w*|πελατ\w*|freelanc\w*|"
    r"ελευθερ\w*|προφιλ|βιογραφικ\w*|cv|αξιολογησ\w*|κριτικ\w*|ειδοποιησ\w*|συνομιλι\w*|προθεσμι\w*|"
    r"προυπολογισμ\w*|λογαριασμ\w*|διαχειριστ\w*|admin\w*|πολιτικ\w*|πληρωμ\w*|εγκριση|cover letter|"
    r"συνοδευτικ\w*|assistant|βοηθος|εφαρμογ\w*|πλατφορμ\w*|διαφων\w*|προμηθει\w*|μηνυματα|"
    r"applications?|polic(?:y|ies)|terms|deadlines?|clients?|accounts?|payments?|proposals?|profiles?|"
    r"notifications?|invoices?|disputes?|platform|commission|budget|users?|employers?|portfolio)\b"
)


def is_out_of_scope(message: str) -> bool:
    """True only for a request that is clearly not about ErgoHub."""
    text = _norm(message)
    if not text:
        return False
    if _is_injection(message) or _asks_for_a_genre(text):
        return True
    if _PLATFORM.search(text):
        return False
    return bool(
        _HARD_TOPICS.search(text)
        or _SOFT_TOPICS.search(text)
        or _WHO_WAS_NAME.search(message)
        or _asks_for_a_soft_genre(text)
        or _asks_for_code(text)
        or _writes_something_personal(text)
    )


def refusal_for(message: str) -> str:
    """The fixed refusal in the language of the message: English only when it has Latin letters and no Greek."""
    lowered = message.lower()
    has_greek = re.search(r"[α-ωά-ώ]", lowered) is not None
    has_latin = re.search(r"[a-z]", lowered) is not None
    return REFUSAL_EN if has_latin and not has_greek else REFUSAL_EL


def out_of_scope_reply(message: str | None) -> str | None:
    """The refusal to send instead of an answer, or None when the model may answer."""
    if message and is_out_of_scope(message):
        return refusal_for(message)
    return None
