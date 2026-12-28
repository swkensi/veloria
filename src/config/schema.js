export const TIME_ZONE = 'Asia/Kolkata';
export const START = '2026-12-22';
export const END = '2027-12-31';

export const D = [];
for (let t = Date.parse(START); t <= Date.parse(END); t += 864e5) {
  D.push(new Date(t).toISOString().slice(0, 10));
}

export const MONTHS = [...new Set(D.map((d) => d.slice(0, 7)))];

export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());

export const clamp = (d) => (d < START ? START : d > END ? END : d);

export const nice = (
  d,
  opts = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
) => new Date(d + 'T12:00Z').toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });

export const DEFAULT_HABIT_NAMES = [
  'Yoga',
  'Workout',
  'Walking',
  'Healthy eating',
  'Hydration',
  'Sleep routine',
  'Skincare',
  'Haircare',
  'Journaling',
  'Reading',
  'Coding practice',
  'DSA',
  'Technical learning',
  'English speaking',
  'GATE preparation',
];

export const defaultHabits = () =>
  DEFAULT_HABIT_NAMES.map((n, i) => ({ id: 'h' + i, n }));

export const F = {
  activities: [
    'Timeline',
    'date@,title,category:Study|Coding|Fitness|College|Personal|Other,start&,end&,status:Done|Planned|Skipped,description*',
  ],
  goals: [
    'Goals',
    'title,category:Career|GATE DA|Finance|Modelling|Wellness|Communication|Custom,priority:High|Medium|Low,status:Not started|In progress|Done|Paused,progress#,start@,target@,milestones and action steps*,notes and history*',
  ],
  learning: [
    'Learning',
    'date@,area:Programming|DSA|Software project|AI and ML|GATE DA|English,topic,difficulty:Easy|Medium|Hard,hours#,problems solved#,mock score#,accuracy percent#,revision:New|Revise|Revised,GitHub or live link,notes and mistakes*',
  ],
  career: [
    'Career',
    'company,role,type:Internship|Full-time|Freelance|Campus|Hackathon|Other,status:Saved|Applied|Online test|Interview|Offer|Deadline Passed|Rejected|Withdrawn|Archived,applied on@,deadline@,compensation,location,link,contact or referral,notes and round updates*',
  ],
  money: [
    'Money',
    'date@,kind:Income|Expense|Savings|Investment|Business experiment,category,amount#,description',
  ],
  wellness: [
    'Wellness',
    'date@,type:Workout|Yoga|Walking|Nutrition|Water|Sleep|Skincare|Haircare|Posture|Grooming,minutes#,quantity,note*',
  ],
  events: [
    'Events',
    'title,date@,category:Deadline|Exam|Placement|Birthday|Milestone|Appointment|Personal,repeat:None|Weekly|Monthly|Yearly,notes',
  ],
  memories: [
    'Memories',
    'title,date@,category:Achievement|Certificate|Trip|People|Screenshot|Moment,tags,photo^,caption*',
  ],
  vision: [
    'Vision and bucket list',
    'title,category:Career|Finance|Academics|Fitness|Modelling|Style|Travel|Confidence|Lifestyle,status:Dreaming|Planning|Done,completed on@,photo^,description*',
  ],
  growth: [
    'Becoming',
    'month (date)@,confidence out of 10#,discipline out of 10#,consistency out of 10#,communication out of 10#,leadership out of 10#,emotional awareness out of 10#,time management out of 10#,independence out of 10#,self-care out of 10#,what changed and what I learned*,habits that improved or need attention*,proud of*,avoiding*,change next month*',
  ],
  letters: ['Letters', 'title,open on@,letter*'],
};

export const COLLECTIONS = Object.keys(F);

export const Q = {
  'My day':
    'What did I do, accomplish and learn?|What did I avoid, or where did time go?',
  'My feelings':
    'How am I feeling, and why?|What am I grateful for or want to remember?',
  'My development': 'Career, study, exercise, English, self-care: what moved?',
  Tomorrow: 'My top three priorities|Something to finish or improve',
};

export const MOODS = ['Happy', 'Calm', 'Okay', 'Tired', 'Anxious', 'Sad', 'Depressed', 'Angry', 'Energetic', 'Bored', 'Excited', 'Highly energetic', ''];
export const ENERGIES = ['High', 'Medium', 'Low', 'positive', 'negative'];
export const Frequency = ['at The Level', 'Below the level', 'Above the Level'];
export const ActionTaken = ["Completed all", "Completed most of it", "Completed some of it", "Completed less than half of it", "Did not complete any of it"]


export const CSV_MODULES = [
  'money',
  'learning',
  'wellness',
  'activities',
  'events',
  'career',
  'goals',
];

export function parseFieldSpec(spec) {
  return spec.split(',').map((raw) => {
    const m = raw.match(/^(.*?)(?::(.*)|([#@*^&]))?$/);
    const name = m[1];
    const options = m[2] ? m[2].split('|') : null;
    const typeChar = m[3] || '';
    const kind = options
      ? 'select'
      : typeChar === '*'
      ? 'textarea'
      : typeChar === '^'
      ? 'file'
      : typeChar === '#'
      ? 'number'
      : typeChar === '@'
      ? 'date'
      : typeChar === '&'
      ? 'time'
      : 'text';
    return { name, options, kind };
  });
}

export function fieldNamesFor(col) {
  if (!F[col]) return [];
  return parseFieldSpec(F[col][1])
    .filter((f) => f.kind !== 'file')
    .map((f) => f.name);
}

export function itemTitle(row) {
  return (
    row.title ||
    (row.company && row.role ? `${row.company} — ${row.role}` : row.company) ||
    row.topic ||
    row.category ||
    row.type ||
    row.date ||
    row['month (date)'] ||
    'Entry'
  );
}
