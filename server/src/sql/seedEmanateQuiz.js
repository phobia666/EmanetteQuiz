import 'dotenv/config';
import { pool } from '../db.js';

const QUIZ_TITLE = 'Emanate Magazine Quiz';
const QUIZ_INSTRUCTIONS =
  '50 questions across 5 sequential categories (10 questions per category). 10 marks per correct answer.';
const TIME_PER_QUESTION = 15;

const LETTER_TO_INDEX = { A: 0, B: 1, C: 2, D: 3 };

const CATEGORIES = [
  {
    position: 1,
    title:
      'THE CHEMISTRY OF SPACE: HOW CHEMICAL ENGINEERS WILL TERRAFORM MARS & BUILD OFF-WORLD REFINERIES',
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
    position: 2,
    title: 'CNSL-BASED EPOXY HARDENERS',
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
    position: 3,
    title: "CAN MACHINES SOLVE WHAT MATHEMATICIANS COULDN'T?",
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
    position: 4,
    title: 'BEAUTY THAT HEALS, PLASTICS THAT VANISH',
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
    position: 5,
    title: 'SHRINKING THE PLANT: HOW MICROREACTORS ARE RESHAPING CHEMICAL ENGINEERING',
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
];

export async function seedEmanateQuiz() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Find or insert the quiz
    const [existingQuizzes] = await conn.query(
      'SELECT id FROM quizzes WHERE title = ? ORDER BY id LIMIT 1',
      [QUIZ_TITLE]
    );

    let quizId;
    if (existingQuizzes.length > 0) {
      quizId = existingQuizzes[0].id;
      await conn.query(
        'UPDATE quizzes SET instructions = ?, time_per_question = ? WHERE id = ?',
        [QUIZ_INSTRUCTIONS, TIME_PER_QUESTION, quizId]
      );
    } else {
      const [res] = await conn.query(
        'INSERT INTO quizzes (title, instructions, time_per_question) VALUES (?, ?, ?)',
        [QUIZ_TITLE, QUIZ_INSTRUCTIONS, TIME_PER_QUESTION]
      );
      quizId = res.insertId;
    }

    let overallPosition = 0;

    // 2. Upsert categories, questions, and options idempotently
    for (const cat of CATEGORIES) {
      const [existingCats] = await conn.query(
        'SELECT id FROM categories WHERE quiz_id = ? AND position = ?',
        [quizId, cat.position]
      );

      let categoryId;
      if (existingCats.length > 0) {
        categoryId = existingCats[0].id;
        await conn.query('UPDATE categories SET title = ? WHERE id = ?', [
          cat.title,
          categoryId,
        ]);
      } else {
        const [catRes] = await conn.query(
          'INSERT INTO categories (quiz_id, title, position) VALUES (?, ?, ?)',
          [quizId, cat.title, cat.position]
        );
        categoryId = catRes.insertId;
      }

      for (let qIdx = 0; qIdx < cat.questions.length; qIdx++) {
        const q = cat.questions[qIdx];
        const categoryPosition = qIdx + 1;
        overallPosition += 1;

        const [existingQs] = await conn.query(
          'SELECT id FROM questions WHERE quiz_id = ? AND position = ?',
          [quizId, overallPosition]
        );

        let questionId;
        if (existingQs.length > 0) {
          questionId = existingQs[0].id;
          await conn.query(
            `UPDATE questions
             SET category_id = ?, category_position = ?, text = ?, type = 'single', points = 10
             WHERE id = ?`,
            [categoryId, categoryPosition, q.text, questionId]
          );
        } else {
          const [qRes] = await conn.query(
            `INSERT INTO questions
             (quiz_id, category_id, text, type, points, time_limit, position, category_position, correct_answer)
             VALUES (?, ?, ?, 'single', 10, NULL, ?, ?, '[]')`,
            [quizId, categoryId, q.text, overallPosition, categoryPosition]
          );
          questionId = qRes.insertId;
        }

        const optionIds = [];
        for (let oIdx = 0; oIdx < q.options.length; oIdx++) {
          const optPos = oIdx + 1;
          const label = q.options[oIdx];

          const [existingOpts] = await conn.query(
            'SELECT id FROM options WHERE question_id = ? AND position = ?',
            [questionId, optPos]
          );

          let optionId;
          if (existingOpts.length > 0) {
            optionId = existingOpts[0].id;
            await conn.query('UPDATE options SET label = ? WHERE id = ?', [
              label,
              optionId,
            ]);
          } else {
            const [optRes] = await conn.query(
              'INSERT INTO options (question_id, label, position) VALUES (?, ?, ?)',
              [questionId, label, optPos]
            );
            optionId = optRes.insertId;
          }
          optionIds.push(optionId);
        }

        // Remove any extra options if question previously had > 4 options
        await conn.query(
          'DELETE FROM options WHERE question_id = ? AND position > 4',
          [questionId]
        );

        const correctOptIdx = LETTER_TO_INDEX[q.answer];
        if (correctOptIdx === undefined || !optionIds[correctOptIdx]) {
          throw new Error(
            `Invalid answer key "${q.answer}" for question ${overallPosition}`
          );
        }

        await conn.query(
          'UPDATE questions SET correct_answer = ? WHERE id = ?',
          [JSON.stringify([optionIds[correctOptIdx]]), questionId]
        );
      }
    }

    await conn.commit();
    console.log(`Seeded "${QUIZ_TITLE}" (quiz_id=${quizId}) with 5 categories and ${overallPosition} questions.`);
    return quizId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Allow direct CLI execution: node src/sql/seedEmanateQuiz.js
if (process.argv[1] && process.argv[1].endsWith('seedEmanateQuiz.js')) {
  seedEmanateQuiz()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
