#!/usr/bin/env python3
import json
import os
import re
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "reading"
PUBLIC_DIR = BASE_DIR / "public" / "atlas" / "reading"
INDEX_PATH = BASE_DIR / "public" / "atlas" / "index.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

with open(INDEX_PATH, "r", encoding="utf-8") as f:
    atlas_data = json.load(f)

words_dict = {w[1].lower(): w[0] for w in atlas_data.get("words", [])}

CATALOG = [
    {
        "id": "reading-education-gutenberg-23",
        "topic": "education",
        "topicName": "Education",
        "title": "Learning to Read and Write Against Adversity",
        "author": "Frederick Douglass",
        "source": "Project Gutenberg #23 (Narrative of the Life of Frederick Douglass)",
        "cefr": "B2",
        "gid": 23,
        "search_anchor": "The plan which I adopted, and the one by which I was most successful",
        "length_chars": 2800,
        "questions": [
            {
                "type": "mcq",
                "question": "How did the author initially learn to improve his reading and writing skills?",
                "options": [
                    "By attending a public university.",
                    "By converting neighborhood boys into teachers and using bread as compensation.",
                    "By purchasing an expensive encyclopedia.",
                    "By using an automated printing press."
                ],
                "answer": 1,
                "explanation": "Douglass describes making friends of little white boys in the street and converting them into teachers, compensating them with bread."
            },
            {
                "type": "tfng",
                "question": "The author encountered no legal or social obstacles during his pursuit of literacy.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The text clearly illustrates that learning to read was forbidden and fraught with severe danger under enslavement."
            }
        ]
    },
    {
        "id": "reading-work-gutenberg-11231",
        "topic": "work",
        "topicName": "Work & Career",
        "title": "The Scrivener and the Rituals of Wall Street Legal Offices",
        "author": "Herman Melville",
        "source": "Project Gutenberg #11231 (Bartleby, the Scrivener)",
        "cefr": "B2",
        "gid": 11231,
        "search_anchor": "I am a rather elderly man. The nature of my avocations",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "What primary profession is portrayed in this account of Wall Street?",
                "options": [
                    "Maritime whaling captain",
                    "Master in Chancery and legal scrivener copying law documents",
                    "Railroad engineer",
                    "Telegraph operator"
                ],
                "answer": 1,
                "explanation": "The narrator explains his position as an officer of the court and master in Chancery employing copyists."
            },
            {
                "type": "tfng",
                "question": "Legal scriveners in the nineteenth century relied exclusively on computerized word processors.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The text describes manual handwriting and copying of long legal papers on paper desks."
            }
        ]
    },
    {
        "id": "reading-technology-gutenberg-35",
        "topic": "technology",
        "topicName": "Technology",
        "title": "The Fourth Dimension and Chronological Navigation",
        "author": "H.G. Wells",
        "source": "Project Gutenberg #35 (The Time Machine)",
        "cefr": "B2",
        "gid": 35,
        "search_anchor": "The Time Traveller (for so it will be convenient to speak of him)",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "According to the Time Traveller, what constitutes the fourth dimension of space-time?",
                "options": [
                    "Electric voltage",
                    "Time or Duration",
                    "Magnetic attraction",
                    "Gravitational density"
                ],
                "answer": 1,
                "explanation": "The speaker argues that there is no difference between Time and any of the three dimensions of Space except that our consciousness moves along it."
            },
            {
                "type": "tfng",
                "question": "The Time Traveller asserts that a solid body can exist in physical reality without duration in time.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The text explicitly states that any real body must have extension in four directions: Length, Breadth, Thickness, and Duration."
            }
        ]
    },
    {
        "id": "reading-science-gutenberg-2680",
        "topic": "science",
        "topicName": "Science",
        "title": "Physical Meaning of Geometrical Propositions",
        "author": "Albert Einstein",
        "source": "Project Gutenberg #2680 (Relativity)",
        "cefr": "C1",
        "gid": 2680,
        "search_anchor": "Geometry sets out from certain conceptions such as \"plane,\"",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "How does empirical physics bridge theoretical geometry with physical reality according to Einstein?",
                "options": [
                    "By discarding all mathematical logic.",
                    "By correlating geometric concepts with real, rigid measuring bodies.",
                    "By relying solely on visual illusions.",
                    "By forbidding coordinate measurements."
                ],
                "answer": 1,
                "explanation": "Einstein asserts that geometric propositions become statements about physical bodies when linked to rigid measuring rods."
            },
            {
                "type": "tfng",
                "question": "Pure geometry by itself contains physical observations about natural objects.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Einstein explains that pure geometry deals with formal logical relations and not physical observations until coordinates are physically realized."
            }
        ]
    },
    {
        "id": "reading-environment-gutenberg-20417",
        "topic": "environment",
        "topicName": "Environment",
        "title": "Glacial Erosion and the Sculpting of Alpine Landscapes",
        "author": "John Muir",
        "source": "Project Gutenberg #20417 (The Mountains of California)",
        "cefr": "B2",
        "gid": 20417,
        "search_anchor": "Making our way up the valley along the riverbank, we come to the foot",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "What natural geological force is primarily credited with shaping the Sierra valleys in Muir's observations?",
                "options": [
                    "Volcanic lava flows",
                    "Glacial action and ice sheets grinding the granite bedrock",
                    "Artificial irrigation canals",
                    "Atmospheric wind turbulence alone"
                ],
                "answer": 1,
                "explanation": "Muir details the immense power of ancient glaciers moving through the Sierra Nevada, polishing granite and carving canyons."
            },
            {
                "type": "tfng",
                "question": "John Muir believed alpine forests and mountain watersheds required no human protection or stewardship.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Muir was a passionate pioneer of wilderness conservation who fought vigorously to protect fragile ecosystems."
            }
        ]
    },
    {
        "id": "reading-health-gutenberg-43",
        "topic": "health",
        "topicName": "Health",
        "title": "Dual Psychological Nature and the Physiological Experiment",
        "author": "Robert Louis Stevenson",
        "source": "Project Gutenberg #43 (Dr. Jekyll and Mr. Hyde)",
        "cefr": "B2",
        "gid": 43,
        "search_anchor": "I was born in the year 18-- to a large fortune, endowed besides with excellent parts",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "What realization about human nature drives the physician's chemical experiments?",
                "options": [
                    "That humans require no food or water.",
                    "That man is not truly one, but truly two disparate moral natures.",
                    "That illnesses are caused entirely by weather patterns.",
                    "That memories cannot be recorded on paper."
                ],
                "answer": 1,
                "explanation": "The text famously states: 'man is not truly one, but truly two', motivating the split between higher aspirations and darker instincts."
            },
            {
                "type": "tfng",
                "question": "The physiological solution produced an entirely harmonious and trouble-free outcome.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The narrative details the horrifying loss of self-control and destructive consequences of separating the two identities."
            }
        ]
    },
    {
        "id": "reading-society-gutenberg-1342",
        "topic": "society",
        "topicName": "Society",
        "title": "Courtship, Propriety, and Social Stratification in Rural England",
        "author": "Jane Austen",
        "source": "Project Gutenberg #1342 (Pride and Prejudice)",
        "cefr": "B2",
        "gid": 1342,
        "search_anchor": "It is a truth universally acknowledged, that a single man in possession of a good fortune",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "What social obsession is satirized in the opening dialogue between the characters?",
                "options": [
                    "Military naval expansion",
                    "Securing financially advantageous marriages for daughters within polite society",
                    "Inventing mechanical spinning machinery",
                    "Agricultural crop rotation schedules"
                ],
                "answer": 1,
                "explanation": "The opening chapters revolve around Mrs. Bennet's fixation on marrying her daughters to wealthy newcomers like Mr. Bingley."
            },
            {
                "type": "tfng",
                "question": "Social standing and family wealth played no role in 19th-century provincial relationships.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The novel highlights how economic fortunes and class status dictate social interaction and courtship opportunities."
            }
        ]
    },
    {
        "id": "reading-government-gutenberg-1232",
        "topic": "government",
        "topicName": "Law & Politics",
        "title": "Statecraft, Prudence, and the Foundations of Sovereign Power",
        "author": "Niccolò Machiavelli",
        "source": "Project Gutenberg #1232 (The Prince)",
        "cefr": "C1",
        "gid": 1232,
        "search_anchor": "All states, all powers, that have held and hold rule over men have been and are either republics or principalities",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "How does Machiavelli classify forms of governance in his introductory analysis?",
                "options": [
                    "Tribal confederations and pirate fleets",
                    "Republics or principalities",
                    "Feudal monasteries and guilds",
                    "Pure democracies without officials"
                ],
                "answer": 1,
                "explanation": "Chapter 1 establishes the fundamental dichotomy between republics and principalities in statecraft."
            },
            {
                "type": "tfng",
                "question": "Machiavelli argues that rulers need not concern themselves with military preparedness or laws.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The treatise stresses that the chief foundations of all states are good laws and good arms."
            }
        ]
    },
    {
        "id": "reading-economy-gutenberg-3300",
        "topic": "economy",
        "topicName": "Economy",
        "title": "The Division of Labour and the Wealth of Nations",
        "author": "Adam Smith",
        "source": "Project Gutenberg #3300 (The Wealth of Nations)",
        "cefr": "B2",
        "gid": 3300,
        "search_anchor": "The greatest improvement in the productive powers of labour",
        "length_chars": 2800,
        "questions": [
            {
                "type": "mcq",
                "question": "What famous manufacturing example does Adam Smith introduce to demonstrate the division of labor?",
                "options": [
                    "A clockmaker workshop",
                    "A pin manufactory",
                    "A modern automobile assembly plant",
                    "A commercial ocean vessel shipyard"
                ],
                "answer": 1,
                "explanation": "Adam Smith uses the manufacture of pins to illustrate how subdividing tasks exponentially multiplies output per worker."
            },
            {
                "type": "tfng",
                "question": "Specialization of labor reduces overall industrial productivity.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Adam Smith demonstrates that division of labor yields the greatest improvement in productive powers."
            }
        ]
    },
    {
        "id": "reading-media-gutenberg-4308",
        "topic": "media",
        "topicName": "Media",
        "title": "The Freedom of Unlicensed Expression and the Printed Word",
        "author": "John Milton",
        "source": "Project Gutenberg #4308 (Areopagitica)",
        "cefr": "C1",
        "gid": 4308,
        "search_anchor": "For books are not absolutely dead things, but do contain a potency of life in them",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "What does Milton metaphorically compare the destruction of a good book to?",
                "options": [
                    "Constructing a public university",
                    "Killing reason itself in the image of God",
                    "Planting an orchard of apple trees",
                    "Painting an artistic landscape"
                ],
                "answer": 1,
                "explanation": "Milton writes that 'he who destroys a good book, kills reason itself, kills the image of God, as it were, in the eye'."
            },
            {
                "type": "tfng",
                "question": "Milton advocates for total prior government censorship before any book can be printed.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Areopagitica is history's most celebrated philosophical polemic against pre-publication licensing and censorship."
            }
        ]
    },
    {
        "id": "reading-arts-gutenberg-174",
        "topic": "arts",
        "topicName": "Arts",
        "title": "The Philosophy of Aestheticism and the Studio of the Artist",
        "author": "Oscar Wilde",
        "source": "Project Gutenberg #174 (The Picture of Dorian Gray)",
        "cefr": "B2",
        "gid": 174,
        "search_anchor": "The studio was filled with the rich odour of roses, and when the light summer wind",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "Where does the opening scene of the novel take place?",
                "options": [
                    "On a crowded commercial railway platform",
                    "Inside the artist Basil Hallward's sunlit studio with a full-length portrait",
                    "In a courtroom during an intellectual trial",
                    "At a public auction house in Paris"
                ],
                "answer": 1,
                "explanation": "The story opens in the artist's studio where Basil Hallward looks upon his portrait of extraordinary personal beauty."
            },
            {
                "type": "tfng",
                "question": "Basil Hallward eagerly desires to exhibit the portrait in public galleries across Europe.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Basil insists he will not exhibit it because he has put too much of his own soul and artistic secret into the canvas."
            }
        ]
    },
    {
        "id": "reading-travel-gutenberg-829",
        "topic": "travel",
        "topicName": "Travel",
        "title": "Shipwreck and Awakening in an Unknown Maritime Territory",
        "author": "Jonathan Swift",
        "source": "Project Gutenberg #829 (Gulliver's Travels)",
        "cefr": "B2",
        "gid": 829,
        "search_anchor": "My father had a small estate in Nottinghamshire; I was the third of five sons",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "What happens to the narrator after his ship founders in violent seas?",
                "options": [
                    "He is rescued by a modern merchant vessel.",
                    "He swims ashore, falls asleep exhausted, and awakens bound to the ground by miniature beings.",
                    "He builds an empire of his own immediately.",
                    "He discovers a vast desert without any inhabitants."
                ],
                "answer": 1,
                "explanation": "Gulliver struggles to shore, sleeps on soft grass, and awakens tied down by slender cords fastened by Lilliputians."
            },
            {
                "type": "tfng",
                "question": "The inhabitants who discover the narrator are giant human beings over fifty feet tall.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "The Lilliputians are human creatures not six inches high carrying miniature bows and arrows."
            }
        ]
    },
    {
        "id": "reading-city-gutenberg-1023",
        "topic": "city",
        "topicName": "City Life",
        "title": "Urban Fog, Mud, and Institutional Inertia in Victorian London",
        "author": "Charles Dickens",
        "source": "Project Gutenberg #1023 (Bleak House)",
        "cefr": "B2",
        "gid": 1023,
        "search_anchor": "London. Michaelmas term lately over, and the Lord Chancellor sitting in Lincoln's Inn Hall",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "What pervasive atmospheric element serves as the central metaphor for London and the legal system?",
                "options": [
                    "Tropical monsoons",
                    "Dense, impenetrable fog hanging over river, bridges, and courts",
                    "Scorching arid heatwaves",
                    "Sub-zero blizzard snowdrifts"
                ],
                "answer": 1,
                "explanation": "Dickens famously describes fog everywhere: fog up the river, fog down the river, and fog at the very heart of the High Court of Chancery."
            },
            {
                "type": "tfng",
                "question": "The High Court of Chancery is depicted as swift, efficient, and inexpensive for ordinary citizens.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Dickens severely criticizes the court for dragging lawsuits out across generations, exhausting estates in legal costs."
            }
        ]
    },
    {
        "id": "reading-nature-gutenberg-28054",
        "topic": "nature",
        "topicName": "Nature",
        "title": "Natural Selection and the Struggle for Existence",
        "author": "Charles Darwin",
        "source": "Project Gutenberg #28054 (The Origin of Species)",
        "cefr": "C1",
        "gid": 28054,
        "search_anchor": "Before entering on the subject of this chapter, I must make a few preliminary remarks",
        "length_chars": 2800,
        "questions": [
            {
                "type": "mcq",
                "question": "What fundamental ecological pressure drives the struggle for existence among biological organisms?",
                "options": [
                    "An abundance of unlimited resources for all species.",
                    "Organisms reproducing at a geometrical ratio exceeding available environmental food and space.",
                    "Complete cooperation without any competitive interactions.",
                    "Mechanical clockwork programming inside cells."
                ],
                "answer": 1,
                "explanation": "Darwin applies Malthusian principles: organisms produce more offspring than can survive, creating an inevitable struggle for life."
            },
            {
                "type": "tfng",
                "question": "Beneficial variations give an individual organism a greater probability of surviving and leaving progeny.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Darwin states that any variation, however slight and from whatever cause, if profitable to an individual, will tend to the preservation of that individual."
            }
        ]
    },
    {
        "id": "reading-daily-gutenberg-205",
        "topic": "daily",
        "topicName": "Daily Life",
        "title": "Simplicity, Deliberate Living, and Everyday Economics",
        "author": "Henry David Thoreau",
        "source": "Project Gutenberg #205 (Walden)",
        "cefr": "B2",
        "gid": 205,
        "search_anchor": "When I wrote the following pages, or rather the bulk of them, I lived alone",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "Why did Thoreau decide to build a cabin and live by Walden Pond?",
                "options": [
                    "To launch an industrial timber corporation.",
                    "To live deliberately, front only the essential facts of life, and practice simplicity.",
                    "To hide from criminal prosecutors.",
                    "To operate a tourist resort for city travellers."
                ],
                "answer": 1,
                "explanation": "Thoreau declares: 'I went to the woods because I wished to live deliberately, to front only the essential facts of life'."
            },
            {
                "type": "tfng",
                "question": "Thoreau believed that accumulating complex material luxuries was essential for true spiritual freedom.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Thoreau continually preaches: 'Simplify, simplify' and warns that material possessions weigh down the human soul."
            }
        ]
    },
    {
        "id": "reading-emotion-gutenberg-1952",
        "topic": "emotion",
        "topicName": "Emotions",
        "title": "Isolation, Confinement, and the Subjective Mind",
        "author": "Charlotte Perkins Gilman",
        "source": "Project Gutenberg #1952 (The Yellow Wallpaper)",
        "cefr": "B2",
        "gid": 1952,
        "search_anchor": "It is very seldom that mere ordinary people like John and myself secure ancestral halls",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "What medical treatment is imposed upon the narrator for her nervous depression?",
                "options": [
                    "Active physical outdoor labor and musical study.",
                    "The 'rest cure' enforcing absolute inactivity, seclusion, and prohibition of writing.",
                    "Immediate release to travel across the continent.",
                    "Electrochemical neurostimulation therapy."
                ],
                "answer": 1,
                "explanation": "Her physician husband enforces complete bed rest and strictly forbids her from engaging in intellectual work or writing."
            },
            {
                "type": "tfng",
                "question": "The narrator finds the yellow wallpaper in her bedroom calming, pleasant, and uplifting.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "She describes the wallpaper as repellent, unclean, irritating, and emotionally oppressive."
            }
        ]
    },
    {
        "id": "reading-thinking-gutenberg-1661",
        "topic": "thinking",
        "topicName": "Mind & Logic",
        "title": "Observation vs Inference in Deductive Reasoning",
        "author": "Arthur Conan Doyle",
        "source": "Project Gutenberg #1661 (The Adventures of Sherlock Holmes)",
        "cefr": "B2",
        "gid": 1661,
        "search_anchor": "To Sherlock Holmes she is always THE woman. I have seldom heard him mention her",
        "length_chars": 2700,
        "questions": [
            {
                "type": "mcq",
                "question": "What distinction does Holmes emphasize when reprimanding Watson's analytical habits?",
                "options": [
                    "The difference between buying books and writing them.",
                    "The distinction between merely seeing and actually observing details.",
                    "The contrast between chemistry and astrology.",
                    "The speed of travel by horse carriage versus train."
                ],
                "answer": 1,
                "explanation": "Holmes famously tells Watson: 'You see, but you do not observe. The distinction is clear.'"
            },
            {
                "type": "tfng",
                "question": "Sherlock Holmes allows emotional sentiments to interfere with his scientific deductions.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Watson notes that for Holmes, strong emotions were abhorrent to his cold, precise, and admirably balanced mind."
            }
        ]
    },
    {
        "id": "reading-sport-gutenberg-7028",
        "topic": "sport",
        "topicName": "Sports",
        "title": "The Sporting Spirit and the Psychology of the Links",
        "author": "P.G. Wodehouse",
        "source": "Project Gutenberg #7028 (The Clicking of Cuthbert)",
        "cefr": "B2",
        "gid": 7028,
        "search_anchor": "The Oldest Member was sitting on the terrace outside the clubhouse",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "Who serves as the philosophical narrator reflecting on sportsmanship in the story?",
                "options": [
                    "A professional tennis referee",
                    "The Oldest Member sitting on the golf clubhouse terrace",
                    "An international marathon champion",
                    "A football club manager"
                ],
                "answer": 1,
                "explanation": "The story centers around the sagacious Oldest Member observing the moral triumphs and trials of golfers on the links."
            },
            {
                "type": "tfng",
                "question": "Golf in the story is treated purely as physical exercise without any mental or emotional discipline.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Wodehouse humorously portrays golf as a profound crucible testing human patience, character, and mental fortitude."
            }
        ]
    },
    {
        "id": "reading-history-gutenberg-730",
        "topic": "history",
        "topicName": "History",
        "title": "The Workhouse System and the Poor Laws in Industrial Britain",
        "author": "Charles Dickens",
        "source": "Project Gutenberg #730 (Oliver Twist)",
        "cefr": "B2",
        "gid": 730,
        "search_anchor": "Among other public buildings in a certain town, which for many reasons",
        "length_chars": 2600,
        "questions": [
            {
                "type": "mcq",
                "question": "In what historical setting does the protagonist's life begin?",
                "options": [
                    "A royal palace in Edinburgh",
                    "A parish workhouse established under the historical Poor Laws",
                    "A commercial sailing vessel at sea",
                    "A military academy in Oxford"
                ],
                "answer": 1,
                "explanation": "The opening chapter records Oliver's birth in a parish workhouse presided over by the parish surgeon and pauper nurse."
            },
            {
                "type": "tfng",
                "question": "Pauper children in nineteenth-century workhouses were provided with luxurious banquets every afternoon.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Dickens vividly exposes the extreme starvation and meager gruel rationed to the children."
            }
        ]
    }
]

def fetch_gutenberg_raw(gid):
    urls = [
        f"https://www.gutenberg.org/cache/epub/{gid}/pg{gid}.txt",
        f"https://www.gutenberg.org/files/{gid}/{gid}-0.txt",
    ]
    for u in urls:
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=12) as r:
                return r.read().decode("utf-8", errors="replace")
        except Exception:
            continue
    return None

def clean_paragraphs(raw_text):
    blocks = re.split(r'\n\s*\n', raw_text)
    cleaned = []
    for b in blocks:
        lines = [l.strip() for l in b.splitlines() if l.strip()]
        if not lines:
            continue
        p = " ".join(lines)
        p = re.sub(r'\s+', ' ', p).strip()
        p = p.replace("_", "").replace("--", "—")
        if len(p) > 60:
            cleaned.append(p)
    return cleaned

word_pattern = re.compile(r'\b[a-zA-Z]{3,}\b')

new_passages = []

for item in CATALOG:
    gid = item["gid"]
    print(f"Processing #{gid} ({item['topic']})...")
    raw = fetch_gutenberg_raw(gid)
    if not raw:
        print(f"Warning: failed to download #{gid}, skipping.")
        continue

    pos = raw.find(item["search_anchor"])
    if pos == -1:
        start_m = re.search(r'\*\*\*\s*START OF (THE |THIS )?PROJECT GUTENBERG', raw, re.I)
        pos = start_m.end() if start_m else 0
        pos += 500

    chunk = raw[pos:pos + item["length_chars"]]
    paras = clean_paragraphs(chunk)
    if len(paras) < 2:
        chunk = raw[pos:pos + item["length_chars"] * 2]
        paras = clean_paragraphs(chunk)

    paras = paras[:5]
    full_text = " ".join(paras)
    tokens = set(w.lower() for w in word_pattern.findall(full_text))
    matched = [{"word": tok, "id": words_dict[tok]} for tok in sorted(tokens) if tok in words_dict]

    passage_obj = {
        "id": item["id"],
        "topic": item["topic"],
        "topicName": item["topicName"],
        "title": item["title"],
        "author": item["author"],
        "source": item["source"],
        "cefr": item["cefr"],
        "paragraphs": paras,
        "questions": item["questions"],
        "vocabulary": matched,
        "wordCount": len(full_text.split())
    }

    new_passages.append(passage_obj)

    md_file = DATA_DIR / f"{passage_obj['id']}.md"
    with open(md_file, "w", encoding="utf-8") as f:
        f.write(f"# {passage_obj['title']}\n\n")
        f.write(f"**Author:** {passage_obj['author']} | **Source:** {passage_obj['source']}\n")
        f.write(f"**Topic:** {passage_obj['topicName']} (`{passage_obj['topic']}`) | **Level:** {passage_obj['cefr']} | **Words:** {passage_obj['wordCount']}\n\n")
        f.write("## Reading Passage\n\n")
        for p in passage_obj["paragraphs"]:
            f.write(f"{p}\n\n")
        f.write("## Comprehension Questions\n\n")
        for idx, q in enumerate(passage_obj["questions"], 1):
            f.write(f"### Question {idx} ({q['type'].upper()})\n")
            f.write(f"{q['question']}\n\n")
            for o_idx, opt in enumerate(q["options"]):
                marker = " [x]" if o_idx == q["answer"] else " [ ]"
                f.write(f"-{marker} {opt}\n")
            f.write(f"\n*Explanation:* {q['explanation']}\n\n")
        f.write("## Linked Stella Vocabulary\n\n")
        f.write(", ".join(f"[{m['word']}](#word/{m['id']})" for m in passage_obj["vocabulary"][:40]))
        f.write("\n")

    json_file = DATA_DIR / f"{passage_obj['id']}.json"
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(passage_obj, f, ensure_ascii=False, indent=2)

existing_passages_file = PUBLIC_DIR / "passages.json"
existing_list = []
if existing_passages_file.exists():
    with open(existing_passages_file, "r", encoding="utf-8") as f:
        existing_list = json.load(f)

existing_ids = {p["id"] for p in existing_list}
for p in new_passages:
    if p["id"] not in existing_ids:
        existing_list.append(p)
    else:
        for idx, item in enumerate(existing_list):
            if item["id"] == p["id"]:
                existing_list[idx] = p
                break

manifest = [
    {
        "id": p["id"],
        "topic": p["topic"],
        "topicName": p.get("topicName", p["topic"].capitalize()),
        "title": p["title"],
        "author": p.get("author", "Academic Corpus"),
        "cefr": p["cefr"],
        "wordCount": p["wordCount"],
        "questionCount": len(p.get("questions", [])),
        "vocabCount": len(p.get("vocabulary", []))
    }
    for p in existing_list
]

with open(DATA_DIR / "index.json", "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

with open(PUBLIC_DIR / "index.json", "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

with open(PUBLIC_DIR / "passages.json", "w", encoding="utf-8") as f:
    json.dump(existing_list, f, ensure_ascii=False, indent=2)

print(f"Successfully processed {len(new_passages)} Gutenberg reading passages.")
print(f"Total passages now in catalog: {len(existing_list)}")
