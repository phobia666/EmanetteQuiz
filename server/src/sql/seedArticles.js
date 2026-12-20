import 'dotenv/config';
import { pool } from '../db.js';

const TIME_PER_QUESTION = 30;
const LETTER_TO_INDEX = { A: 0, B: 1, C: 2, D: 3 };

const ARTICLES = [
  {
    articleNumber: 1,
    slug: 'chemistry-of-space-mars-refineries',
    title:
      'The Chemistry of Space: How Chemical Engineers Will Terraform Mars & Build Off-World Refineries',
    description:
      'Explore in-situ resource utilization (ISRU), Martian atmospheric chemistry, and off-world fuel production.',
    displayOrder: 1,
    imagePath: '/images/articles/chemistry-of-space.svg',
    questions: [
      {
        text: 'What does ISRU stand for?',
        options: [
          'In-Situ Resource Utilization',
          'Internal Space Research Unit',
          'Integrated System for Rocket Usage',
          'In-Space Reactor Unit',
        ],
        answer: 'A',
      },
      {
        text: 'Which gas makes up most of the Martian atmosphere?',
        options: ['Nitrogen', 'Oxygen', 'Carbon dioxide', 'Argon'],
        answer: 'C',
      },
      {
        text: 'Which NASA instrument produced oxygen on Mars?',
        options: ['SAM', 'MOXIE', 'RIMFAX', 'SHERLOC'],
        answer: 'B',
      },
      {
        text: 'Why is it difficult for humans to breathe on Mars?',
        options: [
          'The air is very thick and humid',
          'The thin air is mostly carbon dioxide with very little oxygen',
          'There is too much oxygen in the air',
          'The planet is too close to the Sun',
        ],
        answer: 'B',
      },
      {
        text: 'Why is making fuel on Mars better than carrying it from Earth?',
        options: [
          'It reduces the launch mass and the cost of the mission',
          'Fuel from Earth cannot burn in space',
          'Rockets do not need fuel to leave Mars',
          'Mars has large natural petrol reserves',
        ],
        answer: 'A',
      },
      {
        text: 'What is the chemical formula of methane?',
        options: ['CO₂', 'H₂O', 'NH₃', 'CH₄'],
        answer: 'D',
      },
      {
        text: 'How does the greenhouse effect warm a planet?',
        options: [
          'By blocking all sunlight from reaching it',
          'By moving the planet closer to the Sun',
          'By trapping part of the heat that the surface gives off',
          'By producing heat inside the planet’s rocks',
        ],
        answer: 'C',
      },
      {
        text: 'Mars’ gravity is about what fraction of Earth’s?',
        options: ['0.16g', '0.38g', '0.75g', '1.2g'],
        answer: 'B',
      },
      {
        text: 'The direct change of dry ice into vapour is called:',
        options: ['Condensation', 'Evaporation', 'Sublimation', 'Deposition'],
        answer: 'C',
      },
      {
        text: 'What lies under the Martian surface that can give water?',
        options: ['Lava', 'Crude oil', 'Ice', 'Coal'],
        answer: 'C',
      },
    ],
  },
  {
    articleNumber: 2,
    slug: 'cnsl-based-epoxy-hardeners',
    title: 'CNSL-Based Epoxy Hardeners',
    description:
      'Bio-based cardanol hardeners from cashew nut shell liquid, curing chemistry, and green engineering.',
    displayOrder: 2,
    imagePath: '/images/articles/cnsl-epoxy-hardeners.svg',
    questions: [
      {
        text: 'CNSL is obtained from:',
        options: ['Coconut shells', 'Cashew nut shells', 'Castor seeds', 'Cotton seeds'],
        answer: 'B',
      },
      {
        text: 'What happens to epoxy resin during curing?',
        options: [
          'It evaporates and leaves only colour behind',
          'It melts into a thinner liquid',
          'It separates into oil and water',
          'Its molecules link into a network and it becomes solid',
        ],
        answer: 'D',
      },
      {
        text: 'CNSL-based hardeners are derived mainly from:',
        options: ['Cardanol', 'Toluene', 'Xylene', 'Glycerol'],
        answer: 'A',
      },
      {
        text: 'Which of these is a common use of epoxy?',
        options: ['Cooking', 'Adhesives', 'Fuel', 'Fertiliser'],
        answer: 'B',
      },
      {
        text: 'Why are industries looking for bio-based chemicals?',
        options: [
          'They reduce dependence on fossil resources',
          'They never need any processing',
          'They can be made without any energy',
          'They are always free of cost',
        ],
        answer: 'A',
      },
      {
        text: 'What does VOC stand for?',
        options: [
          'Very Oily Chemical',
          'Volatile Oxygen Carbon',
          'Volatile Organic Compound',
          'Viscous Organic Coating',
        ],
        answer: 'C',
      },
      {
        text: 'Which statement best explains the idea of green chemistry?',
        options: [
          'Using only green-coloured chemicals',
          'Designing products and processes that reduce waste and hazards',
          'Producing as much as possible regardless of waste',
          'Studying only the chemistry of plants',
        ],
        answer: 'B',
      },
      {
        text: 'Which is a disadvantage of traditional solvent-based hardeners?',
        options: [
          'VOC emissions',
          'Renewable sourcing',
          'Low carbon footprint',
          'Easy biodegradation',
        ],
        answer: 'A',
      },
      {
        text: 'Which of these is a non-renewable resource?',
        options: ['Cashew shells', 'Sunlight', 'Wind', 'Crude oil'],
        answer: 'D',
      },
      {
        text: 'What is the main job of a cooling tower?',
        options: ['To cool water', 'To store fuel', 'To mix resin', 'To crush solids'],
        answer: 'A',
      },
    ],
  },
  {
    articleNumber: 3,
    slug: 'can-machines-solve-what-mathematicians-couldnt',
    title: "Can Machines Solve What Mathematicians Couldn't?",
    description:
      'AI-assisted mathematical proofs, Navier-Stokes fluid equations, verification, and responsible AI use.',
    displayOrder: 3,
    imagePath: '/images/articles/machines-mathematicians.svg',
    questions: [
      {
        text: 'Which equations describe the motion of liquids and gases?',
        options: ['Maxwell', 'Navier-Stokes', 'Schrödinger', 'Arrhenius'],
        answer: 'B',
      },
      {
        text: 'For about how long have mathematicians been asking this fluid question?',
        options: ['10 years', '30 years', '90 years', '500 years'],
        answer: 'C',
      },
      {
        text: 'Why is checking a mathematical proof important?',
        options: [
          'It makes the proof longer',
          'It removes the need for logic',
          'It confirms that every step follows correctly from the previous one',
          'It guarantees the author gets an award',
        ],
        answer: 'C',
      },
      {
        text: 'What is the most responsible way for a student to use AI?',
        options: [
          'Copy its answers without reading them',
          'Use it as an aid and verify what it says',
          'Believe it because computers cannot be wrong',
          'Hide that it was used when asked',
        ],
        answer: 'B',
      },
      {
        text: 'According to the article, how many AI agents were used?',
        options: ['100', '1,000', '10,000', '1,00,000'],
        answer: 'C',
      },
      {
        text: 'According to the article, how long did the system take to produce the proof?',
        options: ['24 hours', '48 hours', '88 hours', '120 hours'],
        answer: 'C',
      },
      {
        text: 'How do AI systems mainly learn?',
        options: [
          'By finding patterns in large amounts of data',
          'By thinking exactly like a human child',
          'By reading the user’s mind',
          'By working without any data at all',
        ],
        answer: 'A',
      },
      {
        text: 'Which of these is an example of a fluid in motion?',
        options: [
          'A brick on a table',
          'A wooden chair',
          'Water running through a pipe',
          'A steel rod',
        ],
        answer: 'C',
      },
      {
        text: 'What concern do the authors raise about credit and errors?',
        options: [
          'Machines cannot be held accountable',
          'AI is too slow',
          'Proofs are too short',
          'Lean is expensive',
        ],
        answer: 'A',
      },
      {
        text: 'The article’s main message is that:',
        options: [
          'AI should be banned from research',
          'Speed is not the same as understanding',
          'Mathematicians are obsolete',
          'Computing power guarantees truth',
        ],
        answer: 'B',
      },
    ],
  },
  {
    articleNumber: 4,
    slug: 'beauty-that-heals-plastics-that-vanish',
    title: 'Beauty That Heals, Plastics That Vanish',
    description:
      'Biomedical polymers, PDRN, hydrogels, controlled drug delivery, and biodegradable alternatives to plastics.',
    displayOrder: 4,
    imagePath: '/images/articles/beauty-heals-plastics-vanish.svg',
    questions: [
      {
        text: 'PDRN stands for:',
        options: [
          'Polydeoxyribonucleotide',
          'Polydimethyl resin network',
          'Protein-derived RNA',
          'Polypeptide DNA repair nutrient',
        ],
        answer: 'A',
      },
      {
        text: 'PDRN is mainly obtained from:',
        options: ['Shark liver', 'Salmon sperm cells', 'Seaweed', 'Silkworms'],
        answer: 'B',
      },
      {
        text: 'Why is controlled drug release useful for patients?',
        options: [
          'It makes the medicine taste better',
          'It releases the whole dose at once',
          'It removes the need for a doctor',
          'It keeps the drug level steady and reduces repeated doses',
        ],
        answer: 'D',
      },
      {
        text: 'Hydrogels are known for their ability to:',
        options: [
          'Conduct electricity',
          'Retain large amounts of water',
          'Resist all degradation',
          'Repel water',
        ],
        answer: 'B',
      },
      {
        text: 'Why is plastic waste a serious environmental concern?',
        options: [
          'It breaks down into pure water within days',
          'It stays for many years and can break into microplastics',
          'It improves the fertility of soil',
          'It cannot be seen in oceans or on land',
        ],
        answer: 'B',
      },
      {
        text: 'A biodegradable material is one that:',
        options: [
          'Never breaks down',
          'Melts only in fire',
          'Breaks down naturally over time',
          'Is made of metal',
        ],
        answer: 'C',
      },
      {
        text: 'A major advantage of biodegradable implants is that:',
        options: [
          'They last forever',
          'No surgical removal is needed',
          'They need no approval',
          'They never release drugs',
        ],
        answer: 'B',
      },
      {
        text: 'What makes a material suitable for use inside the human body?',
        options: [
          'It does its job without causing harmful reactions',
          'It is as heavy as possible',
          'It has a bright colour',
          'It reacts strongly with body tissues',
        ],
        answer: 'A',
      },
      {
        text: 'Which polymer is mentioned as a skin filler?',
        options: ['Poly-L-lactic acid', 'Polyethylene', 'Nylon', 'PET'],
        answer: 'A',
      },
      {
        text: 'What is a common problem with ordinary plastics?',
        options: [
          'They take very long to break down',
          'They dissolve in rain',
          'They cannot be shaped',
          'They are heavier than steel',
        ],
        answer: 'A',
      },
    ],
  },
  {
    articleNumber: 5,
    slug: 'shrinking-the-plant-microreactors',
    title: 'Shrinking the Plant: How Microreactors Are Reshaping Chemical Engineering',
    description:
      'Continuous microchannel reactors, heat transfer, numbering-up scale-up, and precision process control.',
    displayOrder: 5,
    imagePath: '/images/articles/shrinking-the-plant-microreactors.svg',
    questions: [
      {
        text: 'The channel diameter in a microreactor is typically:',
        options: ['1–5 cm', 'Below 1 mm', '10 cm', '1 m'],
        answer: 'B',
      },
      {
        text: 'Smaller channels increase the:',
        options: [
          'Reactor weight',
          'Residence volume',
          'Temperature gradients',
          'Surface area to volume ratio',
        ],
        answer: 'D',
      },
      {
        text: 'Why can heat be removed quickly from a very small channel?',
        options: [
          'The liquid inside stops producing heat',
          'Small channels are always kept in ice',
          'There is more wall area for each unit of fluid volume',
          'Heat cannot be created in small spaces',
        ],
        answer: 'C',
      },
      {
        text: 'Microreactors are usually scaled up by:',
        options: [
          'Making one huge vessel',
          'Adding stirrers',
          'Numbering-up',
          'Raising pressure only',
        ],
        answer: 'C',
      },
      {
        text: 'What is the main difference between batch and continuous processes?',
        options: [
          'Batch uses no chemicals, continuous does',
          'Batch handles one lot at a time, continuous has a steady flow',
          'Batch is only for gases, continuous only for solids',
          'There is no difference between them',
        ],
        answer: 'B',
      },
      {
        text: 'Compared with batch reactors, microreactors offer:',
        options: [
          'Poorer mixing',
          'Larger hot spots',
          'Less uniform products',
          'More precise process control',
        ],
        answer: 'D',
      },
      {
        text: 'Which industry uses microreactors to make drug ingredients?',
        options: ['Pharmaceutical', 'Cement', 'Mining', 'Textile'],
        answer: 'A',
      },
      {
        text: 'What is the main role of a chemical engineer?',
        options: [
          'Designing only buildings and bridges',
          'Writing only mobile applications',
          'Treating patients in hospitals',
          'Turning raw materials into useful products safely and efficiently',
        ],
        answer: 'D',
      },
      {
        text: 'The article says that in chemical engineering:',
        options: [
          'Bigger is always better',
          'Size never matters',
          'Bigger is not always better',
          'Small reactors are useless',
        ],
        answer: 'C',
      },
      {
        text: 'Which benefit do microreactors offer?',
        options: [
          'Slower heat transfer',
          'More waste',
          'Less control',
          'Safer, more efficient processes',
        ],
        answer: 'D',
      },
    ],
  },
  {
    articleNumber: 6,
    slug: 'beyond-the-blue-panels',
    title: 'Beyond the Blue Panels',
    description:
      'Solar photovoltaics, bifacial cells, rooftop solar initiatives, and India’s renewable energy landscape.',
    displayOrder: 6,
    imagePath: '/images/articles/beyond-the-blue-panels.svg',
    questions: [
      {
        text: 'Why is burning fossil fuels harmful for the climate?',
        options: [
          'It cools the atmosphere too much',
          'It releases greenhouse gases that contribute to climate change',
          'It makes sunlight stronger',
          'It has no effect on the environment',
        ],
        answer: 'B',
      },
      {
        text: 'Most solar cells are made from which semiconductor?',
        options: ['Copper', 'Iron', 'Silicon', 'Glass'],
        answer: 'C',
      },
      {
        text: 'The Ministry of New and Renewable Energy estimates India’s solar potential at around:',
        options: ['248 GW', '348 GW', '548 GW', '748 GW'],
        answer: 'D',
      },
      {
        text: 'Which equipment is added to connected panels to form a solar power system?',
        options: ['Generator', 'Inverter', 'Turbine', 'Boiler'],
        answer: 'B',
      },
      {
        text: 'What happens when sunlight hits a solar cell?',
        options: [
          'Its energy makes electrons move, creating an electric current',
          'It heats the cell until it melts',
          'It turns the cell into a battery',
          'It stores the light as water',
        ],
        answer: 'A',
      },
      {
        text: 'Which type of solar cell absorbs sunlight from both its front and rear surfaces?',
        options: ['Tandem', 'Compact', 'Bifacial', 'Perovskite'],
        answer: 'C',
      },
      {
        text: 'Which government initiative encourages households to adopt rooftop solar?',
        options: ['PM Kisan', 'Digital India', 'Make in India', 'PM Surya Ghar'],
        answer: 'D',
      },
      {
        text: 'What does rooftop solar allow a household to do?',
        options: [
          'Generate its own electricity instead of only buying it',
          'Avoid using electricity altogether',
          'Store sunlight inside the walls of the house',
          'Run only on diesel-powered pumps',
        ],
        answer: 'A',
      },
      {
        text: 'Which drawback of solar energy does the article mention?',
        options: [
          'It produces large amounts of smoke',
          'It can be used only once',
          'It works only in coastal areas',
          'It cannot generate power at night',
        ],
        answer: 'D',
      },
      {
        text: 'Which renewable source can turn agricultural and organic waste into useful energy?',
        options: ['Hydropower', 'Biomass', 'Wind', 'Solar'],
        answer: 'B',
      },
    ],
  },
  {
    articleNumber: 7,
    slug: 'role-of-chemical-engineers-industry-5-0',
    title: 'Role of Chemical Engineers in Industry 5.0 (Dr. Parag Thakur)',
    description:
      'Human-machine collaboration, industrial data, digital twins, and predictive maintenance in Industry 5.0.',
    displayOrder: 7,
    imagePath: '/images/articles/industry-5-0.svg',
    questions: [
      {
        text: 'According to the article, which development enabled mass production during the Second Industrial Revolution?',
        options: ['Steam power', 'Electricity', 'Computers', 'Internet of Things'],
        answer: 'B',
      },
      {
        text: 'Which of the following was introduced by Industry 4.0?',
        options: [
          'Steam engines',
          'Assembly lines powered by electricity',
          'Smart factories and the Internet of Things (IoT)',
          'Hand-operated machinery',
        ],
        answer: 'C',
      },
      {
        text: 'What is the broader vision of Industry 5.0 described in the article?',
        options: [
          'Fully automated factories with no human workers',
          'Humans and intelligent machines collaborating for sustainable, resilient and responsible manufacturing',
          'Maximum production at the lowest cost',
          'Replacing chemical engineers with algorithms',
        ],
        answer: 'B',
      },
      {
        text: 'Which resource lies at the heart of the Industry 5.0 transformation?',
        options: ['Industrial data', 'Crude oil', 'Cheap labour', 'Electricity'],
        answer: 'A',
      },
      {
        text: 'The article compares raw industrial data to:',
        options: [
          'A locked treasure chest',
          'A flowing river',
          'Thousands of puzzle pieces scattered across a table',
          'An empty warehouse',
        ],
        answer: 'C',
      },
      {
        text: 'In the example plant, a machine-learning model found that product quality decreases whenever:',
        options: [
          'Pressure drops below a set value',
          'Electricity consumption rises',
          'Customer demand falls',
          'Humidity exceeds a certain level',
        ],
        answer: 'D',
      },
      {
        text: 'A digital twin is best described as:',
        options: [
          'A backup copy of plant data',
          'A virtual representation of a physical machine, process or facility',
          'A second identical reactor',
          'A cybersecurity system',
        ],
        answer: 'B',
      },
      {
        text: 'In Industry 5.0, resilience means the ability of industries to:',
        options: [
          'Produce at maximum capacity at all times',
          'Avoid using data',
          'Anticipate disruptions, respond effectively and recover from unexpected events',
          'Replace all suppliers every year',
        ],
        answer: 'C',
      },
      {
        text: 'Predictive maintenance identifies early signs of equipment failure by analyzing:',
        options: [
          'Customer orders and sales',
          'Vibration, temperature, pressure and performance data',
          'Employee attendance',
          'Raw-material prices',
        ],
        answer: 'B',
      },
      {
        text: 'According to the article, data in Industry 5.0 should:',
        options: [
          'Replace human judgment',
          'Be accepted blindly',
          'Support human judgment, not replace it',
          'Be used only for marketing',
        ],
        answer: 'C',
      },
    ],
  },
  {
    articleNumber: 8,
    slug: 'self-healing-polymers-chemistry-intelligence',
    title: 'Self-Healing Polymers: Where Chemistry Meets Intelligence',
    description:
      'Extrinsic microcapsule and intrinsic reversible-bond self-healing polymers and their chemical engineering principles.',
    displayOrder: 8,
    imagePath: '/images/articles/self-healing-polymers.svg',
    questions: [
      {
        text: 'Self-healing polymers are grouped with which class of materials?',
        options: [
          'Smart and responsive materials',
          'Ceramic materials',
          'Conventional thermoplastics',
          'Composite metals',
        ],
        answer: 'A',
      },
      {
        text: 'In extrinsic self-healing, the healing agent is commonly stored in:',
        options: [
          'The polymer backbone itself',
          'Microcapsules, hollow fibres or microvascular networks',
          'An external spray bottle',
          'Metal fillers',
        ],
        answer: 'B',
      },
      {
        text: 'Which is the correct sequence of the extrinsic self-healing mechanism?',
        options: [
          'Damage, reversible bonds, network reconstruction, crack repaired',
          'Healing-agent release, damage, reservoir rupture, crack filling',
          'Damage, reservoir rupture, healing-agent release, crack filling, chemical reaction, repaired region',
          'Crack filling, damage, chemical reaction, reservoir rupture',
        ],
        answer: 'C',
      },
      {
        text: 'In extrinsic self-healing, the released healing agent hardens in the damaged region through:',
        options: ['Evaporation', 'Polymerization', 'Melting', 'Corrosion'],
        answer: 'B',
      },
      {
        text: 'In intrinsic self-healing, polymer chains reconnect through:',
        options: [
          'Microcapsules releasing a healing agent',
          'Reversible physical or chemical interactions',
          'External welding',
          'Adding new polymer from outside',
        ],
        answer: 'B',
      },
      {
        text: 'Which of the following is a covalent mechanism of intrinsic self-healing?',
        options: [
          'Hydrogen bonding',
          'Ionic interactions',
          'Van der Waals interactions',
          'Diels-Alder reaction',
        ],
        answer: 'D',
      },
      {
        text: "Which chemical engineering tool answers the question 'How fast does the healing reaction occur?'",
        options: [
          'Transport phenomena',
          'Thermodynamics',
          'Reaction engineering',
          'Process design',
        ],
        answer: 'C',
      },
      {
        text: 'Thermodynamics is used to determine:',
        options: [
          'Whether the reversible reaction is favourable under the desired conditions',
          'How microcapsules are manufactured',
          'How the healing agent moves through a crack',
          'The cost of the polymer',
        ],
        answer: 'A',
      },
      {
        text: 'Which institution works on high-strength self-healing block copolymers using mussel-inspired metal-ligand coordination?',
        options: ['IIT Delhi', 'IIT Kharagpur', 'IIT Madras', 'NIT Rourkela'],
        answer: 'B',
      },
      {
        text: 'Cellulose-based self-healing materials using dynamic covalent and non-covalent interactions are researched at:',
        options: ['IIT Bhilai', 'IISc Bengaluru', 'IIT Ropar', 'IIT Delhi'],
        answer: 'D',
      },
    ],
  },
];

export async function seedArticles() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (const art of ARTICLES) {
      const instructions = `10 questions · ${TIME_PER_QUESTION} seconds per question · 10 marks per correct answer.`;

      const [existingQuizzes] = await conn.query(
        'SELECT id FROM quizzes WHERE article_number = ? LIMIT 1',
        [art.articleNumber]
      );

      let quizId;
      if (existingQuizzes.length > 0) {
        quizId = existingQuizzes[0].id;
        await conn.query(
          `UPDATE quizzes
           SET slug = ?, title = ?, instructions = ?, description = ?, time_per_question = ?, display_order = ?, image_path = ?
           WHERE id = ?`,
          [
            art.slug,
            art.title,
            instructions,
            art.description,
            TIME_PER_QUESTION,
            art.displayOrder,
            art.imagePath,
            quizId,
          ]
        );
      } else {
        const [res] = await conn.query(
          `INSERT INTO quizzes
           (article_number, slug, title, instructions, description, time_per_question, display_order, image_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            art.articleNumber,
            art.slug,
            art.title,
            instructions,
            art.description,
            TIME_PER_QUESTION,
            art.displayOrder,
            art.imagePath,
          ]
        );
        quizId = res.insertId;
      }

      for (let qIdx = 0; qIdx < art.questions.length; qIdx++) {
        const q = art.questions[qIdx];
        const pos = qIdx + 1;

        const [existingQs] = await conn.query(
          'SELECT id FROM questions WHERE quiz_id = ? AND position = ? LIMIT 1',
          [quizId, pos]
        );

        let questionId;
        if (existingQs.length > 0) {
          questionId = existingQs[0].id;
          await conn.query(
            `UPDATE questions SET text = ?, type = 'single', points = 10, time_limit = NULL WHERE id = ?`,
            [q.text, questionId]
          );
        } else {
          const [qRes] = await conn.query(
            `INSERT INTO questions (quiz_id, text, type, points, time_limit, position, correct_answer)
             VALUES (?, ?, 'single', 10, NULL, ?, '[]')`,
            [quizId, q.text, pos]
          );
          questionId = qRes.insertId;
        }

        const optionIds = [];
        for (let oIdx = 0; oIdx < q.options.length; oIdx++) {
          const optPos = oIdx + 1;
          const label = q.options[oIdx];

          const [existingOpts] = await conn.query(
            'SELECT id FROM options WHERE question_id = ? AND position = ? LIMIT 1',
            [questionId, optPos]
          );

          let optionId;
          if (existingOpts.length > 0) {
            optionId = existingOpts[0].id;
            await conn.query('UPDATE options SET label = ? WHERE id = ?', [label, optionId]);
          } else {
            const [optRes] = await conn.query(
              'INSERT INTO options (question_id, label, position) VALUES (?, ?, ?)',
              [questionId, label, optPos]
            );
            optionId = optRes.insertId;
          }
          optionIds.push(optionId);
        }

        await conn.query('DELETE FROM options WHERE question_id = ? AND position > 4', [questionId]);

        const correctOptIdx = LETTER_TO_INDEX[q.answer];
        if (correctOptIdx === undefined || !optionIds[correctOptIdx]) {
          throw new Error(`Invalid answer key "${q.answer}" for Article ${art.articleNumber} Q${pos}`);
        }

        await conn.query('UPDATE questions SET correct_answer = ? WHERE id = ?', [
          JSON.stringify([optionIds[correctOptIdx]]),
          questionId,
        ]);
      }
    }

    await conn.commit();
    console.log('Seeded all 8 articles (80 questions, 320 options, 30s/question).');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

if (process.argv[1] && process.argv[1].endsWith('seedArticles.js')) {
  seedArticles()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
