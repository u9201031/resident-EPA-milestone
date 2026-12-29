const staff = [
  { id: 'VS01', name: '測試主治', role: 'vs', pin: '1234', level: '', sort_order: 1, title: '主治醫師', eng: '' },
  { id: 'VS02', name: '測試主治乙', role: 'vs', pin: '1234', level: '', sort_order: 2, title: '主治醫師', eng: '' },
  { id: 'R01', name: '測試住院', role: 'res', pin: '1234', level: 'R3', sort_order: 1, title: '住院醫師', eng: 'Test, Resident' },
  { id: 'R02', name: '測試住院乙', role: 'res', pin: '1234', level: 'R2', sort_order: 2, title: '住院醫師', eng: '' },
  { id: 'SEC', name: '測試秘書', role: 'sec', pin: '8888', level: '', sort_order: 1, title: '秘書', eng: '' }
];

const epa = (row) => ({
  hospital: '嘉義長庚紀念醫院',
  other_proc: '',
  feedback_good: '',
  feedback_improve: '',
  sat_trainee: 8,
  sat_teacher: 8,
  time_eval: 15,
  time_fb: 5,
  ...row
});

export function makeFixture() {
  return {
    staff_users: staff.map(u => ({ ...u })),
    epa_evaluations: [
      epa({
        id: 'EPA_NOV',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-11-01',
        procedure_id: 'EPA02',
        scores: { overall: 2, dims: { mk: 2 } },
        status: 'submitted',
        updated_at: '2026-11-01T01:00:00.000Z'
      }),
      epa({
        id: 'EPA_DEC',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-12-01',
        procedure_id: 'EPA02',
        scores: { overall: 4, dims: { mk: 4 } },
        status: 'submitted',
        updated_at: '2026-12-01T01:00:00.000Z'
      }),
      epa({
        id: 'EPA_DRAFT',
        attending_id: 'VS01',
        resident_id: 'R02',
        eval_date: '2026-12-05',
        procedure_id: 'EPA03',
        scores: { overall: 3, dims: { mk: 3 } },
        sat_trainee: '9',
        sat_teacher: null,
        status: 'draft',
        updated_at: '2026-12-05T01:00:00.000Z'
      }),
      epa({
        id: 'EPA_NA',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-10-15',
        procedure_id: 'EPA02',
        scores: { overall: '未評', dims: { mk: '未評', pc: 4, ics1: 4, ics2: 4, pbli: 4, sbp: 4, tech1: 4, tech2: 4, tech3: 4, prof: 4 } },
        status: 'submitted',
        updated_at: '2026-10-15T01:00:00.000Z'
      })
    ],
    milestone_evaluations: [
      {
        id: 'MS_JUL',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-07-15',
        status: 'submitted',
        scores: { M01: 4 },
        as_counts: {},
        updated_at: '2026-07-15T01:00:00.000Z'
      },
      {
        id: 'MS_NOV',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-11-20',
        status: 'submitted',
        scores: { M01: 2 },
        as_counts: {},
        updated_at: '2026-11-20T01:00:00.000Z'
      },
      {
        id: 'MS_DEC',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-12-20',
        status: 'submitted',
        scores: { M01: 5 },
        as_counts: {},
        updated_at: '2026-12-20T01:00:00.000Z'
      },
      {
        id: 'MS_DEC_EARLY',
        attending_id: 'VS01',
        resident_id: 'R01',
        eval_date: '2026-12-05',
        status: 'submitted',
        scores: { M01: 1 },
        as_counts: {},
        updated_at: '2026-12-05T01:00:00.000Z'
      },
      {
        id: 'MS_DRAFT',
        attending_id: 'VS01',
        resident_id: 'R02',
        eval_date: '2026-12-02',
        status: 'draft',
        scores: { M01: 3 },
        as_counts: {},
        updated_at: '2026-12-02T01:00:00.000Z'
      }
    ],
    milestone_self_evaluations: [
      {
        resident_id: 'R01',
        eval_date: '2025-12-30',
        status: 'submitted',
        scores: { M01: 4 },
        as_counts: {},
        updated_at: '2025-12-30T01:00:00.000Z'
      },
      {
        resident_id: 'R01',
        eval_date: '2026-07-01',
        status: 'submitted',
        scores: { M01: 1 },
        as_counts: {},
        updated_at: '2026-07-01T01:00:00.000Z'
      },
      {
        resident_id: 'R02',
        eval_date: '2025-12-30',
        status: 'submitted',
        scores: { M01: 3 },
        as_counts: {},
        updated_at: '2025-12-30T01:00:00.000Z'
      }
    ]
  };
}
