#!/usr/bin/env python3
import json
import os
import re
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "reading"
PUBLIC_DIR = BASE_DIR / "public" / "atlas" / "reading"
INDEX_PATH = BASE_DIR / "public" / "atlas" / "index.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

with open(INDEX_PATH, "r", encoding="utf-8") as f:
    atlas_data = json.load(f)

words_dict = {w[1].lower(): w[0] for w in atlas_data["words"]}

PASSAGES = [
    {
        "id": "reading-education-01",
        "topic": "education",
        "topicName": "Education",
        "title": "The Transformation of Pedagogy in the Digital Era",
        "cefr": "B2",
        "paragraphs": [
            "Traditional models of formal education long emphasized rote memorization and passive reception of lecture material within a rigid classroom structure. Under this paradigm, the teacher operated as the sole repository of knowledge, dispensing facts that students were expected to reproduce during standardized examinations. However, contemporary cognitive science has demonstrated that meaningful learning requires active engagement, critical inquiry, and iterative feedback.",
            "The integration of digital technology into tertiary and secondary institutions has accelerated this pedagogical transformation. Digital libraries, adaptive learning algorithms, and collaborative virtual workspaces allow learners to navigate complex syllabi at an individualized pace. Furthermore, the flipped classroom approach reverses conventional instruction by presenting theoretical concepts through asynchronous multimedia lectures prior to class, reserving physical sessions for analytical debates and practical problem-solving.",
            "Despite these advancements, educational researchers caution that technological infrastructure alone cannot guarantee academic attainment. Disparities in access to high-speed internet and hardware—frequently termed the digital divide—threaten to exacerbate socioeconomic inequalities among pupils. Consequently, educators and policymakers must balance digital innovation with equitable curricular reform, ensuring that pedagogical goals drive technological adoption rather than commercial expediency."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the primary characteristic of the flipped classroom model described in the passage?",
                "options": [
                    "Students spend all classroom time taking standardized tests.",
                    "Theoretical concepts are studied before class so classroom time is devoted to discussion.",
                    "Teachers stop giving lectures and rely entirely on rote memorization.",
                    "Pupils no longer require any physical classroom attendance."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 explains that flipped classrooms present theoretical concepts via asynchronous lectures before class, reserving physical sessions for analytical debates."
            },
            {
                "type": "tfng",
                "question": "Digital infrastructure by itself is sufficient to ensure high academic performance.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 explicitly states: 'technological infrastructure alone cannot guarantee academic attainment'."
            }
        ]
    },
    {
        "id": "reading-work-01",
        "topic": "work",
        "topicName": "Work & Career",
        "title": "Remote Work and the Evolution of Organizational Culture",
        "cefr": "B2",
        "paragraphs": [
            "The rapid proliferation of telecommuting and hybrid employment models has permanently altered the landscape of the modern workplace. Historically, corporate productivity was closely tethered to physical presence within centralized office buildings, where managerial oversight relied on direct visual supervision. Today, organizations across diverse economic sectors are transitioning toward outcome-oriented evaluation metrics, assessing employees on tangible deliverables rather than hours spent seated at a desk.",
            "This structural shift provides notable advantages for both enterprise employers and remote personnel. Companies can recruit skilled professionals from international talent pools without geographic constraints, while reducing overhead expenses associated with maintaining commercial real estate. Simultaneously, workers report greater autonomy, reduced commuter stress, and enhanced work-life balance, which frequently translates into elevated job satisfaction and organizational loyalty.",
            "Nevertheless, distributed workforces present distinct managerial dilemmas. The attenuation of spontaneous interpersonal interaction can diminish social cohesion and weaken corporate identity, making long-term retention of junior staff challenging. Additionally, blurred boundaries between occupational duties and personal life elevate the risk of occupational burnout. Progressive firms address these liabilities by instituting asynchronous communication protocols and intentional in-person summits."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "How has managerial evaluation changed according to the passage?",
                "options": [
                    "By inspecting physical desks daily.",
                    "By assessing tangible deliverables rather than hours seated at an office desk.",
                    "By eliminating all supervision completely.",
                    "By requiring workers to relocate closer to enterprise headquarters."
                ],
                "answer": 1,
                "explanation": "Paragraph 1 notes that organizations are 'assessing employees on tangible deliverables rather than hours spent seated at a desk'."
            },
            {
                "type": "tfng",
                "question": "Remote work has completely eliminated the danger of employee burnout.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 states that blurred boundaries between work and personal life actually 'elevate the risk of occupational burnout'."
            }
        ]
    },
    {
        "id": "reading-technology-01",
        "topic": "technology",
        "topicName": "Technology",
        "title": "Autonomous Systems and Algorithmic Decision-Making",
        "cefr": "C1",
        "paragraphs": [
            "Artificial intelligence and autonomous decision-making architectures are penetrating critical domains of human society, ranging from diagnostic medical imaging to automated judicial risk assessment and algorithmic financial trading. Unlike deterministic software routines characterized by explicit rules, modern neural networks construct statistical representations derived from vast empirical training corpora. This enables unprecedented pattern recognition capabilities across high-dimensional and non-linear data distributions.",
            "However, the opacity of deep neural representations—colloquially recognized as the black box phenomenon—introduces profound ethical and operational dilemmas. When an algorithmic classifier denies an applicant a line of credit or suggests a surgical intervention, tracing the causal rationale underlying the computation is exceptionally arduous. If historical training records embody societal prejudice or sampling anomalies, the resulting inference engine will systematically perpetuate and amplify systemic discrimination under the guise of mathematical neutrality.",
            "To mitigate these hazards, computer scientists and regulatory agencies are formulating frameworks for explainable artificial intelligence (XAI) and algorithmic accountability. Legislative mandates increasingly mandate that critical automated pipelines incorporate interpretability mechanisms, rigorous audit trails, and mandatory human-in-the-loop oversight. Achieving a balance between predictive efficacy and procedural transparency remains one of the preeminent engineering imperatives of our generation."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the primary operational concern associated with the 'black box' phenomenon in neural networks?",
                "options": [
                    "The algorithms consume too little computational memory.",
                    "It is exceptionally arduous to trace the causal rationale behind automated decisions.",
                    "Machines refuse to process statistical representations.",
                    "Hardware components physically overheat inside black enclosures."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 explains that tracing the causal rationale underlying the computation is exceptionally arduous."
            },
            {
                "type": "tfng",
                "question": "Regulatory bodies are beginning to require human oversight in critical automated pipelines.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 explicitly confirms that legislative mandates require 'mandatory human-in-the-loop oversight'."
            }
        ]
    },
    {
        "id": "reading-science-01",
        "topic": "science",
        "topicName": "Science",
        "title": "CRISPR-Cas9 and the Precision Revolution in Molecular Genetics",
        "cefr": "C1",
        "paragraphs": [
            "The elucidation of the CRISPR-Cas9 microbial adaptive immune mechanism has catalyzed a transformative epoch in biotechnology and functional genomics. Originally identified as an enzymatic defense system utilized by bacteria to cleave foreign bacteriophage nucleic acids, CRISPR has been repurposed into an extraordinarily versatile molecular scalpel capable of site-specific genome engineering across eukaryotic organisms.",
            "The operational elegance of CRISPR lies in its dual-component architecture: a synthetic single-guide RNA sequence designed to identify a homologous genomic locus, coupled with a Cas endonuclease that introduces a double-strand break in the phosphodiester backbone of the target DNA. Cellular repair pathways—either non-homologous end joining or homology-directed repair—are subsequently harnessed to disrupt deleterious gene expressions or insert corrective therapeutic sequences with atomic precision.",
            "Clinical trials targeting hereditary hematologic conditions, such as sickle cell anemia and beta-thalassemia, have yielded promising therapeutic benchmarks. Nonetheless, significant technical impediments persist, specifically off-target enzymatic cleavage events where Cas endonucleases inadvertently cleave non-targeted genomic sequences possessing sequence similarity. Bioethicists concurrently advocate for stringent international governance to prevent germline modifications that would introduce heritable alterations into the human gene pool."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "Where was the CRISPR mechanism originally identified before being adapted for genetic engineering?",
                "options": [
                    "In synthesized laboratory polymers.",
                    "As an enzymatic defense system in bacteria against viruses.",
                    "In human hematopoietic stem cells.",
                    "In ancient geological fossil layers."
                ],
                "answer": 1,
                "explanation": "Paragraph 1 mentions it was 'Originally identified as an enzymatic defense system utilized by bacteria to cleave foreign bacteriophage nucleic acids'."
            },
            {
                "type": "tfng",
                "question": "Off-target cleavage is no longer a technical concern in CRISPR applications.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 states that 'significant technical impediments persist, specifically off-target enzymatic cleavage events'."
            }
        ]
    },
    {
        "id": "reading-environment-01",
        "topic": "environment",
        "topicName": "Environment",
        "title": "Ocean Acidification and Marine Trophic Cascades",
        "cefr": "B2",
        "paragraphs": [
            "Anthropogenic carbon dioxide emissions pose an existential threat not solely to atmospheric equilibrium, but equally to marine chemistry through the process of ocean acidification. Approximately thirty percent of carbon dioxide released into the atmosphere by fossil fuel combustion is absorbed by the surface layers of global oceans. When carbon dioxide dissolves in seawater, it reacts with water molecules to form carbonic acid, which subsequently dissociates into hydrogen ions, precipitating a measurable decline in seawater pH.",
            "The heightened concentration of hydrogen ions exerts a direct chemical toll on marine calcifying organisms, including corals, mollusks, and microscopic pteropods. These species rely on abundant carbonate ions to construct their protective calcium carbonate skeletons and shells. As ambient hydrogen ions bind available carbonate to form bicarbonate, the saturation state of aragonite and calcite plummets, causing existing shells to dissolve and impeding the calcification rates of juvenile organisms.",
            "Because pteropods and zooplankton constitute foundational trophic links in pelagic food webs, their numerical decline cascades upward through higher ecological tiers. Commercial fisheries reliant on salmon, cod, and herring face severe biomass reductions as foundational prey species dwindle. Preserving marine biodiversity consequently demands rapid global decarbonization alongside localized conservation initiatives to protect fragile coastal refugia."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What chemical compound is initially formed when carbon dioxide dissolves in ocean seawater?",
                "options": [
                    "Methane gas",
                    "Carbonic acid",
                    "Calcium carbonate",
                    "Pure nitrogen"
                ],
                "answer": 1,
                "explanation": "Paragraph 1 explains that 'When carbon dioxide dissolves in seawater, it reacts with water molecules to form carbonic acid'."
            },
            {
                "type": "tfng",
                "question": "Declines in pteropod populations can negatively affect commercial fish species like salmon and cod.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 confirms that because pteropods are foundational prey, commercial fisheries reliant on salmon, cod, and herring face severe biomass reductions."
            }
        ]
    },
    {
        "id": "reading-health-01",
        "topic": "health",
        "topicName": "Health",
        "title": "The Human Gut Microbiome and Metabolic Homeostasis",
        "cefr": "B2",
        "paragraphs": [
            "In recent decades, biomedical research has unveiled the critical role played by the human gastrointestinal microbiome in maintaining systemic health and physiological homeostasis. The human digestive tract harbors trillions of symbiotic microorganisms, predominantly bacteria, whose aggregate genomic repertoire exceeds the human genome by several orders of magnitude. Rather than operating as passive commensals, these microbes actively modulate nutrient absorption, immune system calibration, and neuroendocrine signaling.",
            "A primary mechanism through which gut microbiota influence human metabolism is the anaerobic fermentation of non-digestible dietary fibers into short-chain fatty acids (SCFAs), notably acetate, propionate, and butyrate. These metabolic byproducts serve as essential energy substrates for colonocytes and function as potent signaling ligands, regulating glucose metabolism, lipid accumulation, and systemic anti-inflammatory cascades throughout peripheral tissues.",
            "Perturbations in microbial diversity and community composition—clinically designated as dysbiosis—are strongly implicated in an array of chronic non-communicable diseases. Diets saturated with ultra-processed foods, chronic psychological stress, and the indiscriminate administration of broad-spectrum antibiotics severely diminish protective bacterial taxa. Restoring symbiotic microbial equilibrium through tailored prebiotic nutrition, probiotic therapies, and fecal microbiota transplantation represents an advancing frontier in personalized medicine."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What are short-chain fatty acids produced from in the human gastrointestinal tract?",
                "options": [
                    "From the breakdown of artificial food colorings.",
                    "From the anaerobic fermentation of non-digestible dietary fibers.",
                    "Directly synthesized from bone marrow cells.",
                    "From synthetic vitamin supplements."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 highlights 'anaerobic fermentation of non-digestible dietary fibers into short-chain fatty acids (SCFAs)'."
            },
            {
                "type": "tfng",
                "question": "Diets rich in ultra-processed foods help enhance protective gut bacterial diversity.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 explicitly states that ultra-processed diets 'severely diminish protective bacterial taxa'."
            }
        ]
    },
    {
        "id": "reading-society-01",
        "topic": "society",
        "topicName": "Society",
        "title": "Demographic Aging and the Restructuring of Social Contracts",
        "cefr": "B2",
        "paragraphs": [
            "Many developed and middle-income nations are undergoing an unprecedented demographic transition characterized by declining fertility rates and rising life expectancies. As post-war generations attain retirement age, the old-age dependency ratio—the proportion of elderly dependents relative to the active working-age population—is expanding substantially. This shift imposes acute fiscal strains on pay-as-you-go pension architectures, public healthcare systems, and long-term geriatric infrastructure.",
            "Economists warn that a shrinking domestic labor supply can dampen aggregate economic growth and tax revenues unless accompanied by robust productivity enhancements. Furthermore, municipal communities face shrinking service provision in rural localities as younger cohorts migrate to urban metropolises in pursuit of employment opportunities. Consequently, public discourse increasingly debates the longevity of prevailing social contracts and the necessity of raising statutory retirement thresholds.",
            "Navigating this demographic reality necessitates multi-faceted structural policy interventions. Encouraging active aging through continuous professional retraining, incentivizing voluntary deferred retirement, and investing in assistive robotics can maintain workforce productivity. Concurrently, nations are revamping family support policies, subsidizing early childhood education, and modernizing immigration regimes to replenish the labor force and sustain intergenerational solidarity."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the old-age dependency ratio as defined in the reading passage?",
                "options": [
                    "The number of schools divided by the number of hospitals.",
                    "The proportion of elderly dependents relative to the active working-age population.",
                    "The total financial debt of retired individuals.",
                    "The percentage of urban citizens compared to rural workers."
                ],
                "answer": 1,
                "explanation": "Paragraph 1 defines it as 'the proportion of elderly dependents relative to the active working-age population'."
            },
            {
                "type": "tfng",
                "question": "Immigration policies are one of the strategies utilized to replenish shrinking labor forces.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 states nations are 'modernizing immigration regimes to replenish the labor force'."
            }
        ]
    },
    {
        "id": "reading-government-01",
        "topic": "government",
        "topicName": "Law & Politics",
        "title": "Constitutional Checks and the Rule of Law in Contemporary Governance",
        "cefr": "C1",
        "paragraphs": [
            "The foundation of democratic constitutionalism rests upon the doctrine of the separation of powers and the institutional entrenchment of the rule of law. Formulated historically to avert arbitrary tyranny, this framework distributes executive, legislative, and judicial authorities among autonomous institutions, ensuring that no solitary governing body possesses unbridled hegemony over the state apparatus.",
            "Judicial review serves as an indispensable constitutional fulcrum within this tripartite schema. Independent courts are empowered to scrutinize legislative statutes and executive decrees against foundational constitutional benchmarks, invalidating measures that infringe upon civil liberties or exceed statutory jurisdiction. When judicial independence is compromised—through political court-packing, fiscal coercion, or legislative preemption—the institutional safeguards protecting individual citizens against state overreach deteriorate precipitously.",
            "In an era marked by rapid emergency decrees and administrative centralization, preserving robust constitutional equilibrium requires continuous institutional vigilance. Parliaments must retain uninhibited oversight competencies over executive expenditure and surveillance mandates, while civil society and independent media act as public watchdogs. Without pervasive cultural adherence to procedural norms, statutory constitutional guarantees risk deteriorating into nominal parchment barriers."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the primary function of judicial review according to the text?",
                "options": [
                    "To draft commercial budgets for private enterprises.",
                    "To assess statutes and executive decrees against constitutional benchmarks and invalidate unlawful measures.",
                    "To command military expeditions abroad.",
                    "To supervise parliamentary elections on behalf of political parties."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 notes that independent courts 'scrutinize legislative statutes and executive decrees against foundational constitutional benchmarks, invalidating measures that infringe upon civil liberties'."
            },
            {
                "type": "tfng",
                "question": "Independent media and civil society play no significant role in monitoring government authority.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 notes that 'civil society and independent media act as public watchdogs'."
            }
        ]
    },
    {
        "id": "reading-economy-01",
        "topic": "economy",
        "topicName": "Economy",
        "title": "Monetary Policy Transmission and Central Bank Digital Currencies",
        "cefr": "B2",
        "paragraphs": [
            "Central banks occupy a pivotal role in macroeconomic stability, employing interest rate adjustments and open market asset purchases to steer price inflation and employment levels toward optimal targets. In conventional financial architectures, commercial banking intermediaries transmit central bank monetary policy adjustments into the broader real economy by altering the lending rates charged on retail mortgages and corporate credit lines.",
            "The secular decline of physical cash transactions and the emergence of decentralized cryptocurrencies have prompted monetary authorities worldwide to explore Central Bank Digital Currencies (CBDCs). Unlike private decentralized tokens characterized by pronounced speculative volatility, a CBDC represents a sovereign, digital liability of the central bank, conferring the security and legal tender status of sovereign currency within an electronic payment architecture.",
            "Proponents argue that CBDCs can streamline cross-border remittances, curtail domestic transaction costs, and enhance financial inclusion for unbanked demographics. Nevertheless, economists articulate valid apprehensions regarding commercial bank disintermediation. If depositors transfer retail deposits en masse into direct central bank accounts during systemic liquidity distress, private banks could experience severe deposit flight, destabilizing credit origination throughout commercial markets."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "How do CBDCs fundamentally differ from private decentralized cryptocurrencies according to the text?",
                "options": [
                    "CBDCs are only printed on physical paper tokens.",
                    "CBDCs represent a direct sovereign liability of the central bank with legal tender status.",
                    "CBDCs are completely unregulated and anonymous.",
                    "CBDCs cannot be used for electronic payments."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 highlights that 'a CBDC represents a sovereign, digital liability of the central bank, conferring the security and legal tender status of sovereign currency'."
            },
            {
                "type": "tfng",
                "question": "Commercial banks could face deposit flight if consumers shift their funds to direct central bank accounts.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 explains that if depositors transfer retail deposits en masse into direct central bank accounts, private banks could experience severe deposit flight."
            }
        ]
    },
    {
        "id": "reading-media-01",
        "topic": "media",
        "topicName": "Media",
        "title": "Algorithmic Curation and the Fragmentation of the Public Sphere",
        "cefr": "B2",
        "paragraphs": [
            "The 20th-century media ecosystem was dominated by broadcast journalism and mass-circulation print periodicals that served as centralized civic gatekeepers. While not devoid of editorial bias, legacy media institutions provided a shared informational substrate, exposing broad populations to common factual narratives and deliberative public debates across societal cleavages.",
            "The advent of algorithmically driven social media platforms has disintermediated this traditional landscape. Digital platforms employ optimization algorithms calibrated to maximize user engagement, retention, and advertising impressions. Because emotionally polarizing and sensationalist material consistently elicits higher click-through rates than nuanced reporting, algorithmic curation systematically amplifies controversial content, cultivating insular ideological echo chambers.",
            "This informational balkanization impairs democratic deliberation by undermining common consensus on basic scientific and empirical facts. Furthermore, the commercial decline of investigative local journalism leaves institutional corruption unscrutinized at municipal levels. Rebuilding a resilient civic ecosystem requires fostering media literacy, enacting algorithmic transparency mandates, and exploring philanthropic business models for independent journalism."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "Why do social media algorithms tend to amplify polarizing content?",
                "options": [
                    "Because users explicitly request academic peer-reviewed studies.",
                    "Because emotionally polarizing material elicits higher engagement and click-through rates.",
                    "Because governments legally mandate that all news must be controversial.",
                    "Because sensationalist articles cost less electricity to transmit."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 states that 'emotionally polarizing and sensationalist material consistently elicits higher click-through rates than nuanced reporting'."
            },
            {
                "type": "tfng",
                "question": "Investigative local journalism has experienced significant financial expansion due to social media platforms.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 points to 'the commercial decline of investigative local journalism'."
            }
        ]
    },
    {
        "id": "reading-arts-01",
        "topic": "arts",
        "topicName": "Arts",
        "title": "The Reproduction of Art and Authenticity in the Digital Age",
        "cefr": "B2",
        "paragraphs": [
            "In his seminal 1935 philosophical essay, German cultural theorist Walter Benjamin examined how mechanical reproduction stripped original artworks of their singular aura—their unique existence within a specific physical space and historical lineage. When an oil masterpiece is reproduced across millions of postcards, posters, and photographic prints, its tactile presence and venerated authenticity are altered.",
            "In the contemporary epoch of digital distribution and generative synthesis, this query has acquired acute urgency. High-resolution digital scans, immersive virtual galleries, and non-fungible digital tokens (NFTs) introduce unprecedented questions regarding creative ownership, artistic provenance, and aesthetic value. An original canvas retains physical brushstrokes, chemical aging, and archival authenticity that cannot be fully replicated across pixel arrays.",
            "Simultaneously, democratized digital tools have emancipated artistic production from elite institutions. Independent musicians, graphic illustrators, and experimental animators can reach global audiences without corporate patronage or gallery representation. Rather than annihilating artistic expression, the digital medium redefines the boundaries of creative authorship and community participation."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What did Walter Benjamin argue was lost when artworks were mechanically reproduced?",
                "options": [
                    "Their financial value on auction floors.",
                    "Their singular 'aura' and unique physical-historical presence.",
                    "Their physical colors completely faded to monochrome.",
                    "Their legal protection under patent statutes."
                ],
                "answer": 1,
                "explanation": "Paragraph 1 explains that mechanical reproduction 'stripped original artworks of their singular aura—their unique existence within a specific physical space and historical lineage'."
            },
            {
                "type": "tfng",
                "question": "Digital distribution tools have made it harder for independent artists to reach global audiences.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 explains that independent musicians and illustrators 'can reach global audiences without corporate patronage'."
            }
        ]
    },
    {
        "id": "reading-travel-01",
        "topic": "travel",
        "topicName": "Travel",
        "title": "Overtourism and the Preservation of Heritage Ecosystems",
        "cefr": "B2",
        "paragraphs": [
            "The democratization of international aviation and the expansion of online booking platforms have stimulated phenomenal growth in global leisure travel. While tourism constitutes a vital driver of employment, infrastructure development, and foreign currency inflows for recipient economies, unregulated tourist influxes increasingly imperil the cultural integrity and ecological equilibrium of iconic destinations.",
            "Historic European metropolises such as Venice, Amsterdam, and Dubrovnik have become epicenters of overtourism. Excessive visitor density strains municipal waste management systems, degrades fragile historical masonry, and prices local residents out of residential neighborhoods as apartments convert into short-term holiday rentals. Consequently, urban centers risk transforming into sterile tourist enclaves devoid of indigenous neighborhood life.",
            "In response, municipal authorities and national tourism ministries are pioneering sustainable stewardship models. Strategies encompass implementing day-tripper entry levies, establishing dynamic quota systems for congested archaeological heritage zones, and actively marketing peripheral regional attractions to disperse geographic footfall. Sustainable tourism seeks an equilibrium where economic benefits enrich local communities without eroding the natural and cultural assets that inspire visitation."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is one direct negative consequence of converting residential apartments into holiday rentals?",
                "options": [
                    "Local residents are priced out of housing in their historic neighborhoods.",
                    "Municipal tax revenues drop to zero immediately.",
                    "Aviation companies go bankrupt.",
                    "Archaeological sites become completely empty."
                ],
                "answer": 0,
                "explanation": "Paragraph 2 notes that holiday rental conversion 'prices local residents out of residential neighborhoods'."
            },
            {
                "type": "tfng",
                "question": "Marketing peripheral regional attractions helps alleviate congestion in major tourist hubs.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 highlights 'actively marketing peripheral regional attractions to disperse geographic footfall'."
            }
        ]
    },
    {
        "id": "reading-city-01",
        "topic": "city",
        "topicName": "City Life",
        "title": "The 15-Minute City and Urban Human-Centric Design",
        "cefr": "B2",
        "paragraphs": [
            "Modern urban planning was largely shaped by 20th-century functional zoning principles that segregated residential suburbs from industrial complexes and commercial office districts. This paradigm necessitated lengthy automotive commutes, exacerbating vehicular congestion, atmospheric pollution, and social atomization. In response, contemporary urbanists advocate for a radically decentralized human-centric alternative: the 15-Minute City.",
            "Pioneered by urban scholar Carlos Moreno and championed by cities like Paris, the 15-Minute City model posits that all daily necessities—including employment, education, nutritious groceries, medical healthcare, and cultural recreation—should be accessible within a fifteen-minute walk or bicycle ride from an individual's doorstep. Achieving this requires repurposing public space from private vehicle thoroughfares toward pedestrian walkways, dedicated cycling corridors, and multifunctional community hubs.",
            "Skeptics argue that retrofitting sprawling low-density suburban peripheries poses severe logistical and financial challenges. Additionally, without deliberate equity policies, vibrant hyper-local neighborhoods could exacerbate gentrification and deepen spatial inequality. Nonetheless, the framework provides an inspiring blueprint for resilient, low-carbon urban ecosystems that foster public health and communal solidarity."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the core premise of the 15-Minute City urban model?",
                "options": [
                    "All citizens must commute by high-speed trains for at least 15 minutes.",
                    "All daily necessities should be reachable within a 15-minute walk or bike ride.",
                    "Cities should shut down all vehicular traffic for 15 minutes every hour.",
                    "Office buildings must be limited to 15 floors in height."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 specifies that 'all daily necessities... should be accessible within a fifteen-minute walk or bicycle ride from an individual's doorstep'."
            },
            {
                "type": "tfng",
                "question": "Retrofitting sprawling low-density suburbs into 15-minute neighborhoods is quick and requires no substantial financial expenditure.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 notes that retrofitting sprawling suburbs 'poses severe logistical and financial challenges'."
            }
        ]
    },
    {
        "id": "reading-nature-01",
        "topic": "nature",
        "topicName": "Nature",
        "title": "Rewilding and Ecological Restoration in Degraded Landscapes",
        "cefr": "B2",
        "paragraphs": [
            "Conventional conservation strategies historically focused on establishing static protected reserves and preventing human encroachment upon pristine wilderness. While indispensable, passive protection often proves inadequate for rejuvenating ecosystems that have already suffered severe biodiversity attrition, soil erosion, and habitat fragmentation through intensive monoculture agriculture and deforestation.",
            "Ecological rewilding represents an ambitious proactive paradigm that emphasizes restoring natural ecological processes and trophic cascades. A cornerstone of rewilding initiatives is the reintroduction of apex predators and keystone herbivores—such as wolves, beavers, and wild bison—into historical habitats. The reintroduction of wolves into Yellowstone National Park famously transformed the landscape: by curbing overgrazing by elk along riverbanks, vegetation rebounded, stabilizing riverbanks and enabling songbirds, beavers, and aquatic insects to flourish.",
            "Despite widespread scientific enthusiasm, rewilding projects frequently encounter socio-political friction with agricultural stakeholders and pastoral communities who fear livestock predation and property damage. Successful rewilding consequently requires collaborative governance frameworks that compensate farmers for losses, integrate local ecological knowledge, and foster rural ecotourism economies alongside ecological revitalization."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "How did the reintroduction of wolves into Yellowstone National Park benefit riparian vegetation?",
                "options": [
                    "Wolves physically planted native willow trees along the riverbanks.",
                    "Wolves controlled elk overgrazing along rivers, allowing plant life to recover.",
                    "Wolves frightened away floodwaters during spring storms.",
                    "Wolves eliminated all aquatic insects from the river systems."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 explains: 'by curbing overgrazing by elk along riverbanks, vegetation rebounded, stabilizing riverbanks'."
            },
            {
                "type": "tfng",
                "question": "Rewilding projects never face resistance from agricultural communities or farmers.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 points out that rewilding projects 'frequently encounter socio-political friction with agricultural stakeholders'."
            }
        ]
    },
    {
        "id": "reading-daily-01",
        "topic": "daily",
        "topicName": "Daily Life",
        "title": "Circadian Rhythms and the Architecture of Sleep",
        "cefr": "B1",
        "paragraphs": [
            "Human physiology is synchronized to an endogenous 24-hour cycle known as the circadian rhythm. Governed by the suprachiasmatic nucleus located in the hypothalamus of the brain, this biological clock orchestrates core body temperature, hormone secretion, digestive enzyme production, and sleep-wake cycles in response to environmental light cues.",
            "The ubiquity of artificial illumination and electronic device screens emitting high-energy blue wavelength light has disrupted this evolutionary synchronization. Exposure to bright luminescence in the late evening suppresses the secretion of melatonin, the neurohormone responsible for signaling sleep readiness to the brain. Chronic circadian misalignment results in fragmented sleep architecture, diminished cognitive performance, and elevated risks of cardiovascular disease and metabolic dysfunction.",
            "Sleep hygiene researchers advise cultivating proactive behavioral rituals to optimize nocturnal rest. Key practices include maintaining consistent sleep and wake timings, dimming ambient lighting two hours prior to slumber, eliminating caffeine consumption in the late afternoon, and keeping sleeping quarters cool and quiet. Prioritizing restorative sleep is increasingly recognized as a foundational pillar of daily vitality."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "Which hormone is suppressed by exposure to blue light late in the evening?",
                "options": [
                    "Adrenaline",
                    "Melatonin",
                    "Insulin",
                    "Thyroxine"
                ],
                "answer": 1,
                "explanation": "Paragraph 2 states that evening blue light 'suppresses the secretion of melatonin'."
            },
            {
                "type": "tfng",
                "question": "Maintaining consistent bedtimes and wake times helps optimize circadian rhythm health.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 notes key practices including 'maintaining consistent sleep and wake timings'."
            }
        ]
    },
    {
        "id": "reading-emotion-01",
        "topic": "emotion",
        "topicName": "Emotions",
        "title": "Emotional Regulation and Affective Neuroscience",
        "cefr": "B2",
        "paragraphs": [
            "Emotions are complex psycho-physiological reactions triggered by internal evaluations and external environmental stimuli. While evolutionary biologists perceive primary affective states—such as fear, anger, and joy—as adaptive survival heuristics, modern living requires sophisticated regulatory capabilities to modulate intense emotional reactions within intricate social structures.",
            "Affective neuroscience highlights the dynamic reciprocal dialogue between subcortical limbic circuits (such as the amygdala) and higher-order prefrontal cortical structures. Cognitive reappraisal—a cornerstone strategy in cognitive behavioral therapy—involves reframing the subjective meaning of an adverse event prior to an automatic emotional response. Neuroimaging studies confirm that successful reappraisal elevates prefrontal activation while dampening autonomic limbic reactivity.",
            "Conversely, habitual expressive suppression—inwardly burying overt signs of emotional distress—exacts significant physiological and psychological costs. Individuals who rely chronically on emotional suppression exhibit elevated vascular cardiovascular strain and experience diminished subjective well-being. Cultivating emotional granularity and mindfulness practices empowers individuals to label emotional states accurately without falling victim to reactive behavioral impulses."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What does cognitive reappraisal involve in psychological therapy?",
                "options": [
                    "Suppressing all emotions until they permanently disappear.",
                    "Reframing the subjective meaning of an adverse event to modulate the response.",
                    "Avoiding all social interaction with other human beings.",
                    "Taking pharmaceutical tranquilizers every morning."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 defines cognitive reappraisal as 'reframing the subjective meaning of an adverse event prior to an automatic emotional response'."
            },
            {
                "type": "tfng",
                "question": "Habitual expressive suppression of emotions improves cardiovascular health.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 3 notes that individuals who chronically suppress emotions 'exhibit elevated vascular cardiovascular strain'."
            }
        ]
    },
    {
        "id": "reading-thinking-01",
        "topic": "thinking",
        "topicName": "Mind & Logic",
        "title": "Cognitive Biases and Dual-Process Reasoning Theories",
        "cefr": "B2",
        "paragraphs": [
            "Human judgment is not a dispassionate, purely rational computation, but rather the output of evolutionary compromises designed to balance analytical accuracy with cognitive speed. In their pioneering dual-process theory, psychologists Daniel Kahneman and Amos Tversky conceptualized human cognition as comprising two distinct operating modes: System 1 and System 2.",
            "System 1 operates automatically, effortlessly, and rapidly, relying on associative memory and intuitive heuristics to navigate daily tasks without computational paralysis. While remarkably effective for immediate perceptual tasks, System 1 is vulnerable to predictable cognitive biases, such as confirmation bias (favoring evidence that affirms pre-existing beliefs) and the availability heuristic (overestimating the likelihood of memorable events).",
            "In contrast, System 2 is deliberate, analytical, and effortful, required for solving complex mathematical theorems, evaluating logical syllogisms, and weighing conflicting empirical hypotheses. However, because System 2 demands substantial metabolic and attentional resources, humans naturally default to cognitive miserliness. Training individuals in metacognition—the deliberate monitoring of one's own thought processes—serves as an indispensable defense against cognitive traps."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is the defining trait of System 1 in dual-process cognitive theory?",
                "options": [
                    "It is slow, deliberate, and requires heavy concentration.",
                    "It operates automatically, effortlessly, and rapidly using heuristics.",
                    "It can only be activated while a person is asleep.",
                    "It is solely responsible for solving multi-step calculus problems."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 states: 'System 1 operates automatically, effortlessly, and rapidly, relying on associative memory and intuitive heuristics'."
            },
            {
                "type": "tfng",
                "question": "Confirmation bias involves favoring evidence that confirms existing beliefs.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 2 describes confirmation bias as 'favoring evidence that affirms pre-existing beliefs'."
            }
        ]
    },
    {
        "id": "reading-sport-01",
        "topic": "sport",
        "topicName": "Sports",
        "title": "Biomechanics and High-Performance Sports Analytics",
        "cefr": "B2",
        "paragraphs": [
            "Elite athletic performance was traditionally guided by intuitive coaching philosophies and experiential observation. Over the past two decades, however, competitive sports have been revolutionized by high-resolution sports science, computational biomechanics, and kinematic tracking technologies.",
            "Wearable micro-electromechanical sensors, high-speed stereoscopic cameras, and optical tracking systems record millisecond-by-millisecond metrics of athletic movement, including joint torque, force application angles, and cardiovascular exertion. In professional football and basketball, kinematic spatial data reveals tactical movement patterns and passing efficiencies that elude human visual tracking, allowing tactical strategists to optimize team formations mathematically.",
            "Equally critical is the application of predictive analytics in athletic injury prevention. By continuously monitoring external physical load against internal physiological biomarkers, sports physiologists can detect acute muscle fatigue patterns before clinical structural tears or stress fractures materialize. Balancing computational precision with holistic athlete wellness represents the defining benchmark of elite sporting organizations."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "What is one key benefit of predictive analytics in sports science mentioned in the passage?",
                "options": [
                    "Replacing human players with autonomous androids.",
                    "Detecting acute muscle fatigue to prevent severe physical injuries before they happen.",
                    "Eliminating the need for physical exercise.",
                    "Allowing referees to cancel all outdoor tournaments."
                ],
                "answer": 1,
                "explanation": "Paragraph 3 explains that monitoring workload and biomarkers allows physiologists to 'detect acute muscle fatigue patterns before clinical structural tears or stress fractures materialize'."
            },
            {
                "type": "tfng",
                "question": "Tactical strategists in football and basketball rely exclusively on human visual tracking without any digital data.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 1,
                "explanation": "Paragraph 2 states that kinematic spatial data reveals tactical patterns that 'elude human visual tracking'."
            }
        ]
    },
    {
        "id": "reading-history-01",
        "topic": "history",
        "topicName": "History",
        "title": "The Silk Road and Cross-Eurasian Cultural Transmissions",
        "cefr": "B2",
        "paragraphs": [
            "Rather than denoting a single paved thoroughfare, the Silk Road comprised an intricate network of overland trade conduits and maritime routes traversing the Eurasian landmass from China to the Mediterranean basin. Originating during the Han Dynasty, these commercial arteries bridged disparate civilizations across arid deserts, high mountain passes, and maritime straits.",
            "While luxury commodities such as raw silk, porcelain, spices, and precious jade stimulated the initial mercantile incentives, the most profound and enduring consequence of the Silk Road was cross-cultural and intellectual transmission. Oases cities along the Tarim Basin blossomed into multilingual cosmopolises where Buddhist philosophy, Nestorian Christianity, and Zoroastrianism intersected, fostering remarkable syncretic art and scholarly translations.",
            "Furthermore, foundational technological innovations traversed these pathways, reshaping European and Middle Eastern development. The westward dissemination of papermaking, gunpowder formulation, sericulture, and the magnetic compass laid the material groundwork for the Renaissance and the Age of Discovery. Studying the Silk Road illuminates how human progress has consistently flourished through transcontinental dialogue and commercial interdependence."
        ],
        "questions": [
            {
                "type": "mcq",
                "question": "According to the passage, what was the most enduring consequence of the Silk Road?",
                "options": [
                    "The permanent exhaustion of world gold reserves.",
                    "Cross-cultural and intellectual transmission across disparate civilizations.",
                    "The complete destruction of all desert oasis cities.",
                    "The ban of all maritime merchant fleets."
                ],
                "answer": 1,
                "explanation": "Paragraph 2 states that 'the most profound and enduring consequence of the Silk Road was cross-cultural and intellectual transmission'."
            },
            {
                "type": "tfng",
                "question": "Technological innovations such as papermaking and the magnetic compass traveled westward along these trade routes.",
                "options": ["TRUE", "FALSE", "NOT GIVEN"],
                "answer": 0,
                "explanation": "Paragraph 3 notes 'The westward dissemination of papermaking, gunpowder formulation, sericulture, and the magnetic compass'."
            }
        ]
    }
]

word_pattern = re.compile(r'\b[a-zA-Z]{3,}\b')

for p in PASSAGES:
    full_text = " ".join(p["paragraphs"])
    tokens = set(w.lower() for w in word_pattern.findall(full_text))
    matched = []
    for token in sorted(tokens):
        if token in words_dict:
            matched.append({"word": token, "id": words_dict[token]})
    p["vocabulary"] = matched
    p["wordCount"] = len(full_text.split())

    md_file = DATA_DIR / f"{p['id']}.md"
    with open(md_file, "w", encoding="utf-8") as f:
        f.write(f"# {p['title']}\n\n")
        f.write(f"**Topic:** {p['topicName']} (`{p['topic']}`) | **Level:** {p['cefr']} | **Words:** {p['wordCount']}\n\n")
        f.write("## Reading Passage\n\n")
        for para in p["paragraphs"]:
            f.write(f"{para}\n\n")
        f.write("## Comprehension Questions\n\n")
        for idx, q in enumerate(p["questions"], 1):
            f.write(f"### Question {idx} ({q['type'].upper()})\n")
            f.write(f"{q['question']}\n\n")
            for o_idx, opt in enumerate(q["options"]):
                marker = " [x]" if o_idx == q["answer"] else " [ ]"
                f.write(f"-{marker} {opt}\n")
            f.write(f"\n*Explanation:* {q['explanation']}\n\n")
        f.write("## Linked Stella Vocabulary\n\n")
        f.write(", ".join(f"[{item['word']}](#word/{item['id']})" for item in p["vocabulary"][:40]))
        f.write("\n")

for p in PASSAGES:
    json_file = DATA_DIR / f"{p['id']}.json"
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(p, f, ensure_ascii=False, indent=2)

manifest = [
    {
        "id": p["id"],
        "topic": p["topic"],
        "topicName": p["topicName"],
        "title": p["title"],
        "cefr": p["cefr"],
        "wordCount": p["wordCount"],
        "questionCount": len(p["questions"]),
        "vocabCount": len(p["vocabulary"])
    }
    for p in PASSAGES
]

with open(DATA_DIR / "index.json", "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

with open(PUBLIC_DIR / "index.json", "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)

with open(PUBLIC_DIR / "passages.json", "w", encoding="utf-8") as f:
    json.dump(PASSAGES, f, ensure_ascii=False, indent=2)

print(f"Generated {len(PASSAGES)} reading passages.")
print(f"Saved markdown and JSON to: {DATA_DIR}")
print(f"Saved frontend assets to: {PUBLIC_DIR}")
