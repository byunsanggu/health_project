import type { Exercise, Joint, MovementPattern, MuscleGroup } from './types.ts';

/**
 * 시드 운동 데이터베이스.
 *
 * 운동 명칭은 일반 명칭이고, 기여도/관절 스트레스 값은 직접 작성한 코칭 판단이다.
 * 외부 앱의 데이터를 가져오지 않는다 — 항목을 늘릴 때도 같은 원칙을 지킬 것.
 *
 * jointStress 읽는 법:
 *   0.9 이상 = 그 관절이 아프면 사실상 금기
 *   0.6~0.8  = 통증 3점 이상이면 대체 권장
 *   0.3 이하 = 경미한 통증에서는 대체로 수행 가능
 */
/** 목록에서 종목을 고를 때 붙이는 기구 이름. */
export const EQUIPMENT_LABELS_KO: Record<Exercise['equipment'], string> = {
  barbell: '바벨',
  dumbbell: '덤벨',
  machine: '머신',
  cable: '케이블',
  smith: '스미스',
  bodyweight: '맨몸',
  band: '밴드',
};

export const EXERCISES: readonly Exercise[] = [
  // ── 수평 푸시 ───────────────────────────────────────────────
  {
    id: 'barbell-bench-press',
    name: '바벨 벤치프레스', nameEn: 'Barbell Bench Press',
    equipment: 'barbell', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 1, triceps: 0.5, frontDelt: 0.5 },
    jointStress: { shoulder: 0.8, elbow: 0.4, wrist: 0.4 },
  },
  {
    id: 'dumbbell-bench-press',
    name: '덤벨 벤치프레스', nameEn: 'Dumbbell Bench Press',
    equipment: 'dumbbell', pattern: 'horizontalPush', increment: 2,
    contribution: { chest: 1, triceps: 0.4, frontDelt: 0.5 },
    jointStress: { shoulder: 0.6, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'machine-chest-press',
    name: '머신 체스트프레스', nameEn: 'Machine Chest Press',
    equipment: 'machine', pattern: 'horizontalPush', increment: 5,
    contribution: { chest: 1, triceps: 0.4, frontDelt: 0.4 },
    jointStress: { shoulder: 0.4, elbow: 0.25 },
  },
  {
    id: 'incline-dumbbell-press',
    name: '인클라인 덤벨프레스', nameEn: 'Incline Dumbbell Press',
    equipment: 'dumbbell', pattern: 'horizontalPush', increment: 2,
    contribution: { chest: 0.9, frontDelt: 0.7, triceps: 0.4 },
    jointStress: { shoulder: 0.65, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'push-up',
    name: '푸시업', nameEn: 'Push-Up',
    equipment: 'bodyweight', pattern: 'horizontalPush', increment: 0,
    contribution: { chest: 0.8, triceps: 0.5, frontDelt: 0.4, abs: 0.25 },
    jointStress: { shoulder: 0.45, elbow: 0.3, wrist: 0.6 },
  },
  /*
   * 맨몸 종목 — 헬스장 한가운데서 기구를 기다리지 않고 하는 것들. 보조 · 고립
   * 자리에 섞어서, 머신으로만 채운 하루가 되지 않게 한다.
   */
  {
    id: 'inverted-row',
    name: '인버티드 로우', nameEn: 'Inverted Row',
    equipment: 'bodyweight', pattern: 'horizontalPull', increment: 0,
    contribution: { back: 0.85, biceps: 0.5, rearDelt: 0.45, abs: 0.25 },
    jointStress: { shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 'pike-push-up',
    name: '파이크 푸시업', nameEn: 'Pike Push-Up',
    equipment: 'bodyweight', pattern: 'verticalPush', increment: 0,
    contribution: { frontDelt: 0.85, triceps: 0.5, sideDelt: 0.3, chest: 0.25 },
    jointStress: { shoulder: 0.75, elbow: 0.3, wrist: 0.6 },
  },
  {
    id: 'glute-bridge',
    name: '글루트 브릿지', nameEn: 'Glute Bridge',
    equipment: 'bodyweight', pattern: 'isolation', increment: 0,
    contribution: { glutes: 0.9, hamstrings: 0.35 },
    jointStress: { lowBack: 0.15, knee: 0.1 },
  },
  {
    id: 'reverse-crunch',
    name: '리버스 크런치', nameEn: 'Reverse Crunch',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.9 },
    jointStress: { lowBack: 0.15 },
  },
  {
    id: 'bodyweight-reverse-lunge',
    name: '맨몸 리버스 런지', nameEn: 'Bodyweight Reverse Lunge',
    equipment: 'bodyweight', pattern: 'lunge', increment: 0, unilateral: true,
    contribution: { quads: 0.75, glutes: 0.7, hamstrings: 0.3 },
    jointStress: { knee: 0.35, hip: 0.25 },
  },
  {
    id: 'cable-fly',
    name: '케이블 플라이', nameEn: 'Cable Fly',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { chest: 1, frontDelt: 0.25 },
    jointStress: { shoulder: 0.5, elbow: 0.15 },
  },
  {
    id: 'pec-deck',
    name: '펙덱 플라이', nameEn: 'Pec Deck',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { chest: 1 },
    jointStress: { shoulder: 0.4, elbow: 0.1 },
  },

  // ── 수직 푸시 ───────────────────────────────────────────────
  {
    id: 'barbell-overhead-press',
    name: '바벨 오버헤드프레스', nameEn: 'Barbell Overhead Press',
    equipment: 'barbell', pattern: 'verticalPush', increment: 2.5,
    contribution: { frontDelt: 1, sideDelt: 0.5, triceps: 0.5, abs: 0.25, traps: 0.25 },
    jointStress: { shoulder: 0.9, elbow: 0.4, wrist: 0.4, lowBack: 0.4 },
  },
  {
    id: 'landmine-press',
    name: '랜드마인 프레스', nameEn: 'Landmine Press',
    equipment: 'barbell', pattern: 'verticalPush', increment: 2.5,
    contribution: { frontDelt: 0.9, chest: 0.4, triceps: 0.4, abs: 0.3 },
    jointStress: { shoulder: 0.35, elbow: 0.25, lowBack: 0.25 },
  },
  {
    id: 'seated-dumbbell-press',
    name: '시티드 덤벨 숄더프레스', nameEn: 'Seated Dumbbell Shoulder Press',
    equipment: 'dumbbell', pattern: 'verticalPush', increment: 2,
    contribution: { frontDelt: 1, sideDelt: 0.5, triceps: 0.4 },
    jointStress: { shoulder: 0.65, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'machine-shoulder-press',
    name: '머신 숄더프레스', nameEn: 'Machine Shoulder Press',
    equipment: 'machine', pattern: 'verticalPush', increment: 5,
    contribution: { frontDelt: 1, sideDelt: 0.4, triceps: 0.4 },
    jointStress: { shoulder: 0.45, elbow: 0.25 },
  },

  // ── 수직 풀 ────────────────────────────────────────────────
  {
    id: 'pull-up',
    name: '풀업', nameEn: 'Pull-Up',
    equipment: 'bodyweight', pattern: 'verticalPull', increment: 2.5,
    contribution: { back: 1, biceps: 0.5, rearDelt: 0.3, forearms: 0.4, abs: 0.25 },
    jointStress: { shoulder: 0.6, elbow: 0.4, wrist: 0.3 },
  },
  {
    id: 'lat-pulldown',
    name: '랫 풀다운', nameEn: 'Lat Pulldown',
    equipment: 'cable', pattern: 'verticalPull', increment: 5,
    contribution: { back: 1, biceps: 0.5, rearDelt: 0.25, forearms: 0.3 },
    jointStress: { shoulder: 0.4, elbow: 0.3 },
  },
  {
    id: 'neutral-grip-pulldown',
    name: '중립그립 풀다운', nameEn: 'Neutral-Grip Pulldown',
    equipment: 'cable', pattern: 'verticalPull', increment: 5,
    contribution: { back: 1, biceps: 0.5, forearms: 0.3 },
    jointStress: { shoulder: 0.25, elbow: 0.25 },
  },

  // ── 수평 풀 ────────────────────────────────────────────────
  {
    id: 'barbell-row',
    name: '바벨 로우', nameEn: 'Barbell Row',
    equipment: 'barbell', pattern: 'horizontalPull', increment: 2.5,
    contribution: { back: 1, rearDelt: 0.5, biceps: 0.4, traps: 0.4 },
    jointStress: { lowBack: 0.8, shoulder: 0.4, elbow: 0.3 },
  },
  {
    id: 'chest-supported-row',
    name: '체스트 서포티드 로우', nameEn: 'Chest-Supported Row',
    equipment: 'machine', pattern: 'horizontalPull', increment: 5,
    contribution: { back: 1, rearDelt: 0.5, biceps: 0.4, traps: 0.4 },
    jointStress: { lowBack: 0.1, shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 'seated-cable-row',
    name: '시티드 케이블 로우', nameEn: 'Seated Cable Row',
    equipment: 'cable', pattern: 'horizontalPull', increment: 5,
    contribution: { back: 1, rearDelt: 0.4, biceps: 0.4, traps: 0.3 },
    jointStress: { lowBack: 0.3, shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 'face-pull',
    name: '페이스 풀', nameEn: 'Face Pull',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { rearDelt: 1, traps: 0.5, back: 0.25 },
    jointStress: { shoulder: 0.25, elbow: 0.2 },
  },
  {
    id: 'reverse-pec-deck',
    name: '리버스 펙덱', nameEn: 'Reverse Pec Deck',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { rearDelt: 1, traps: 0.3 },
    jointStress: { shoulder: 0.2 },
  },

  // ── 스쿼트 / 런지 ──────────────────────────────────────────
  {
    id: 'back-squat',
    name: '백 스쿼트', nameEn: 'Back Squat',
    equipment: 'barbell', pattern: 'squat', increment: 5,
    contribution: { quads: 1, glutes: 0.7, hamstrings: 0.1, abs: 0.4 },
    jointStress: { knee: 0.75, lowBack: 0.7, hip: 0.5, ankle: 0.5, shoulder: 0.3 },
  },
  {
    id: 'hack-squat',
    name: '핵 스쿼트', nameEn: 'Hack Squat',
    equipment: 'machine', pattern: 'squat', increment: 10,
    contribution: { quads: 1, glutes: 0.5, hamstrings: 0.1 },
    jointStress: { knee: 0.7, lowBack: 0.2, hip: 0.35, ankle: 0.4 },
  },
  {
    id: 'leg-press',
    name: '레그프레스', nameEn: 'Leg Press',
    equipment: 'machine', pattern: 'squat', increment: 10,
    contribution: { quads: 1, glutes: 0.6, hamstrings: 0.1 },
    jointStress: { knee: 0.5, lowBack: 0.15, hip: 0.3 },
  },
  {
    id: 'goblet-squat',
    name: '고블릿 스쿼트', nameEn: 'Goblet Squat',
    equipment: 'dumbbell', pattern: 'squat', increment: 2,
    contribution: { quads: 0.9, glutes: 0.5, abs: 0.4 },
    jointStress: { knee: 0.5, lowBack: 0.3, hip: 0.35, ankle: 0.4 },
  },
  {
    id: 'walking-lunge',
    name: '워킹 런지', nameEn: 'Walking Lunge',
    equipment: 'dumbbell', pattern: 'lunge', increment: 2, unilateral: true,
    contribution: { quads: 0.8, glutes: 0.9, hamstrings: 0.4, calves: 0.25 },
    jointStress: { knee: 0.6, hip: 0.4, lowBack: 0.25, ankle: 0.4 },
  },
  {
    id: 'leg-extension',
    name: '레그 익스텐션', nameEn: 'Leg Extension',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { quads: 1 },
    jointStress: { knee: 0.55 },
  },

  // ── 힌지 ───────────────────────────────────────────────────
  {
    id: 'conventional-deadlift',
    name: '컨벤셔널 데드리프트', nameEn: 'Conventional Deadlift',
    equipment: 'barbell', pattern: 'hinge', increment: 5,
    contribution: { hamstrings: 0.9, glutes: 1, back: 0.7, traps: 0.5, forearms: 0.5, quads: 0.3 },
    jointStress: { lowBack: 0.95, hip: 0.6, knee: 0.35, wrist: 0.3 },
  },
  {
    id: 'romanian-deadlift',
    name: '루마니안 데드리프트', nameEn: 'Romanian Deadlift',
    equipment: 'barbell', pattern: 'hinge', increment: 2.5,
    contribution: { hamstrings: 1, glutes: 0.8, back: 0.4, forearms: 0.4 },
    jointStress: { lowBack: 0.8, hip: 0.5, knee: 0.15 },
  },
  {
    id: 'hip-thrust',
    name: '힙 쓰러스트', nameEn: 'Hip Thrust',
    equipment: 'barbell', pattern: 'hinge', increment: 5,
    contribution: { glutes: 1, hamstrings: 0.5, quads: 0.25 },
    jointStress: { hip: 0.35, lowBack: 0.25, knee: 0.2 },
  },
  {
    id: 'lying-leg-curl',
    name: '라잉 레그컬', nameEn: 'Lying Leg Curl',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { hamstrings: 1, calves: 0.25 },
    jointStress: { knee: 0.35, lowBack: 0.15 },
  },
  {
    id: 'back-extension',
    name: '백 익스텐션', nameEn: 'Back Extension',
    equipment: 'bodyweight', pattern: 'hinge', increment: 2.5,
    contribution: { glutes: 0.7, hamstrings: 0.7, back: 0.25 },
    jointStress: { lowBack: 0.45, hip: 0.3 },
  },

  // ── 팔 / 어깨 고립 ────────────────────────────────────────
  {
    id: 'lateral-raise',
    name: '레터럴 레이즈', nameEn: 'Lateral Raise',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { sideDelt: 1, traps: 0.25 },
    jointStress: { shoulder: 0.4, elbow: 0.15 },
  },
  {
    id: 'cable-lateral-raise',
    name: '케이블 레터럴 레이즈', nameEn: 'Cable Lateral Raise',
    equipment: 'cable', pattern: 'isolation', increment: 2.5, unilateral: true,
    contribution: { sideDelt: 1 },
    jointStress: { shoulder: 0.3 },
  },
  {
    id: 'barbell-curl',
    name: '바벨 컬', nameEn: 'Barbell Curl',
    equipment: 'barbell', pattern: 'isolation', increment: 2.5,
    contribution: { biceps: 1, forearms: 0.4 },
    jointStress: { elbow: 0.45, wrist: 0.45 },
  },
  {
    id: 'incline-dumbbell-curl',
    name: '인클라인 덤벨컬', nameEn: 'Incline Dumbbell Curl',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { biceps: 1, forearms: 0.3 },
    jointStress: { elbow: 0.35, shoulder: 0.25, wrist: 0.2 },
  },
  {
    id: 'hammer-curl',
    name: '해머 컬', nameEn: 'Hammer Curl',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { biceps: 0.8, forearms: 0.8 },
    jointStress: { elbow: 0.3, wrist: 0.15 },
  },
  {
    id: 'triceps-pushdown',
    name: '트라이셉스 푸시다운', nameEn: 'Triceps Pushdown',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.35, wrist: 0.2 },
  },
  {
    id: 'overhead-cable-extension',
    name: '오버헤드 케이블 익스텐션', nameEn: 'Overhead Cable Extension',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.45, shoulder: 0.35 },
  },

  // ── 코어 / 종아리 ─────────────────────────────────────────
  {
    id: 'standing-calf-raise',
    name: '스탠딩 카프레이즈', nameEn: 'Standing Calf Raise',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { calves: 1 },
    jointStress: { ankle: 0.4, knee: 0.15 },
  },
  {
    id: 'hanging-leg-raise',
    name: '행잉 레그레이즈', nameEn: 'Hanging Leg Raise',
    equipment: 'bodyweight', pattern: 'core', increment: 2.5,
    contribution: { abs: 1, forearms: 0.3 },
    jointStress: { shoulder: 0.3, lowBack: 0.25 },
  },
  {
    id: 'cable-crunch',
    name: '케이블 크런치', nameEn: 'Cable Crunch',
    equipment: 'cable', pattern: 'core', increment: 2.5,
    contribution: { abs: 1 },
    jointStress: { lowBack: 0.3 },
  },
  {
    id: 'plank',
    name: '플랭크', nameEn: 'Plank',
    equipment: 'bodyweight', pattern: 'core', increment: 0, measure: 'seconds',
    contribution: { abs: 0.8, glutes: 0.25 },
    jointStress: { shoulder: 0.2, lowBack: 0.15 },
  },
  // 가슴
  {
    id: 'incline-barbell-press', name: '인클라인 바벨프레스', nameEn: 'Incline Barbell Press',
    equipment: 'barbell', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 0.9, frontDelt: 0.7, triceps: 0.5 },
    jointStress: { shoulder: 0.75, elbow: 0.35, wrist: 0.4 },
  },
  {
    id: 'decline-barbell-press', name: '디클라인 바벨프레스', nameEn: 'Decline Barbell Press',
    equipment: 'barbell', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 1, triceps: 0.5, frontDelt: 0.25 },
    jointStress: { shoulder: 0.6, elbow: 0.4, wrist: 0.4 },
  },
  {
    id: 'chest-dip', name: '딥스 (가슴)', nameEn: 'Chest Dip',
    equipment: 'bodyweight', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 1, triceps: 0.7, frontDelt: 0.4 },
    jointStress: { shoulder: 0.8, elbow: 0.5, wrist: 0.4 },
  },
  {
    id: 'smith-bench-press', name: '스미스 벤치프레스', nameEn: 'Smith Machine Bench Press',
    equipment: 'smith', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 1, triceps: 0.5, frontDelt: 0.4 },
    jointStress: { shoulder: 0.6, elbow: 0.35, wrist: 0.35 },
  },
  {
    id: 'low-to-high-cable-fly', name: '로우 투 하이 케이블 플라이', nameEn: 'Low-to-High Cable Fly',
    equipment: 'cable', pattern: 'isolation', increment: 2.5, unilateral: true,
    contribution: { chest: 1, frontDelt: 0.3 },
    jointStress: { shoulder: 0.45, elbow: 0.15 },
  },
  {
    id: 'floor-press', name: '플로어 프레스', nameEn: 'Floor Press',
    equipment: 'barbell', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 0.8, triceps: 0.8, frontDelt: 0.3 },
    jointStress: { shoulder: 0.35, elbow: 0.45, wrist: 0.35 },
  },

  // 등
  {
    id: 'chin-up', name: '친업 (언더그립)', nameEn: 'Chin-Up',
    equipment: 'bodyweight', pattern: 'verticalPull', increment: 2.5,
    contribution: { back: 1, biceps: 0.8, rearDelt: 0.25, forearms: 0.4 },
    jointStress: { shoulder: 0.5, elbow: 0.5, wrist: 0.3 },
  },
  {
    id: 'one-arm-dumbbell-row', name: '원암 덤벨 로우', nameEn: 'One-Arm Dumbbell Row',
    equipment: 'dumbbell', pattern: 'horizontalPull', increment: 2, unilateral: true,
    contribution: { back: 1, rearDelt: 0.4, biceps: 0.4, traps: 0.4, forearms: 0.3 },
    jointStress: { lowBack: 0.35, shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 't-bar-row', name: 'T바 로우', nameEn: 'T-Bar Row',
    equipment: 'barbell', pattern: 'horizontalPull', increment: 2.5,
    contribution: { back: 1, rearDelt: 0.5, traps: 0.5, biceps: 0.4 },
    jointStress: { lowBack: 0.7, shoulder: 0.35, elbow: 0.3 },
  },
  {
    id: 'pendlay-row', name: '펜들레이 로우', nameEn: 'Pendlay Row',
    equipment: 'barbell', pattern: 'horizontalPull', increment: 2.5,
    contribution: { back: 1, rearDelt: 0.5, traps: 0.5, biceps: 0.4 },
    jointStress: { lowBack: 0.8, shoulder: 0.4, elbow: 0.3 },
  },
  {
    id: 'straight-arm-pulldown', name: '스트레이트 암 풀다운', nameEn: 'Straight-Arm Pulldown',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { back: 1, triceps: 0.25 },
    jointStress: { shoulder: 0.4, elbow: 0.15 },
  },
  {
    id: 'assisted-pull-up', name: '어시스트 풀업', nameEn: 'Assisted Pull-Up',
    equipment: 'machine', pattern: 'verticalPull', increment: 5,
    contribution: { back: 1, biceps: 0.5, forearms: 0.3 },
    jointStress: { shoulder: 0.45, elbow: 0.35 },
  },

  // 어깨 · 승모
  {
    id: 'arnold-press', name: '아놀드 프레스', nameEn: 'Arnold Press',
    equipment: 'dumbbell', pattern: 'verticalPush', increment: 2,
    contribution: { frontDelt: 1, sideDelt: 0.6, triceps: 0.4 },
    jointStress: { shoulder: 0.7, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'machine-lateral-raise', name: '머신 레터럴 레이즈', nameEn: 'Machine Lateral Raise',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { sideDelt: 1 },
    jointStress: { shoulder: 0.3 },
  },
  {
    id: 'front-raise', name: '프론트 레이즈', nameEn: 'Front Raise',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { frontDelt: 1, sideDelt: 0.25 },
    jointStress: { shoulder: 0.45, elbow: 0.15 },
  },
  {
    id: 'cable-rear-delt-fly', name: '케이블 리어델트 플라이', nameEn: 'Cable Rear Delt Fly',
    equipment: 'cable', pattern: 'isolation', increment: 2.5, unilateral: true,
    contribution: { rearDelt: 1, traps: 0.25 },
    jointStress: { shoulder: 0.25 },
  },
  {
    id: 'barbell-shrug', name: '바벨 슈러그', nameEn: 'Barbell Shrug',
    equipment: 'barbell', pattern: 'isolation', increment: 2.5,
    contribution: { traps: 1, forearms: 0.4 },
    jointStress: { neck: 0.3, shoulder: 0.25, wrist: 0.25, lowBack: 0.25 },
  },
  {
    id: 'dumbbell-shrug', name: '덤벨 슈러그', nameEn: 'Dumbbell Shrug',
    equipment: 'dumbbell', pattern: 'isolation', increment: 2,
    contribution: { traps: 1, forearms: 0.4 },
    jointStress: { neck: 0.25, shoulder: 0.2, wrist: 0.2 },
  },

  // 이두
  {
    id: 'preacher-curl', name: '프리처 컬', nameEn: 'Preacher Curl',
    equipment: 'barbell', pattern: 'isolation', increment: 2.5,
    contribution: { biceps: 1, forearms: 0.3 },
    jointStress: { elbow: 0.5, wrist: 0.35 },
  },
  {
    id: 'cable-curl', name: '케이블 컬', nameEn: 'Cable Curl',
    equipment: 'cable', pattern: 'isolation', increment: 2.5,
    contribution: { biceps: 1, forearms: 0.3 },
    jointStress: { elbow: 0.3, wrist: 0.25 },
  },
  {
    id: 'concentration-curl', name: '컨센트레이션 컬', nameEn: 'Concentration Curl',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1, unilateral: true,
    contribution: { biceps: 1 },
    jointStress: { elbow: 0.3 },
  },

  // 삼두
  {
    id: 'close-grip-bench-press', name: '클로즈그립 벤치프레스', nameEn: 'Close-Grip Bench Press',
    equipment: 'barbell', pattern: 'horizontalPush', increment: 2.5,
    contribution: { triceps: 1, chest: 0.6, frontDelt: 0.4 },
    jointStress: { elbow: 0.5, shoulder: 0.5, wrist: 0.45 },
  },
  {
    id: 'skull-crusher', name: '스컬 크러셔', nameEn: 'Skull Crusher',
    equipment: 'barbell', pattern: 'isolation', increment: 2.5,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.6, wrist: 0.35 },
  },
  {
    id: 'triceps-dip', name: '딥스 (삼두)', nameEn: 'Triceps Dip',
    equipment: 'bodyweight', pattern: 'verticalPush', increment: 2.5,
    contribution: { triceps: 1, chest: 0.5, frontDelt: 0.3 },
    jointStress: { shoulder: 0.7, elbow: 0.5, wrist: 0.4 },
  },
  {
    id: 'triceps-kickback', name: '트라이셉스 킥백', nameEn: 'Triceps Kickback',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1, unilateral: true,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.25, shoulder: 0.2 },
  },

  // 하체 — 스쿼트 계열
  {
    id: 'front-squat', name: '프론트 스쿼트', nameEn: 'Front Squat',
    equipment: 'barbell', pattern: 'squat', increment: 2.5,
    contribution: { quads: 1, glutes: 0.5, abs: 0.5 },
    // 바를 어깨 앞에 얹는다(프론트 랙) — 어깨가 아픈 날 스쿼트 대체로 나오면 안 된다
    jointStress: { knee: 0.8, lowBack: 0.5, hip: 0.4, wrist: 0.5, ankle: 0.55, shoulder: 0.3 },
  },
  {
    id: 'bulgarian-split-squat', name: '불가리안 스플릿 스쿼트', nameEn: 'Bulgarian Split Squat',
    equipment: 'dumbbell', pattern: 'lunge', increment: 2, unilateral: true,
    contribution: { quads: 0.9, glutes: 1, hamstrings: 0.4 },
    jointStress: { knee: 0.6, hip: 0.5, ankle: 0.4, lowBack: 0.2 },
  },
  {
    id: 'step-up', name: '스텝업', nameEn: 'Step-Up',
    equipment: 'dumbbell', pattern: 'lunge', increment: 2, unilateral: true,
    contribution: { quads: 0.8, glutes: 0.9, hamstrings: 0.3 },
    jointStress: { knee: 0.45, hip: 0.4, ankle: 0.3 },
  },
  {
    id: 'smith-squat', name: '스미스 스쿼트', nameEn: 'Smith Machine Squat',
    equipment: 'smith', pattern: 'squat', increment: 2.5,
    contribution: { quads: 1, glutes: 0.5, hamstrings: 0.1 },
    jointStress: { knee: 0.65, lowBack: 0.35, hip: 0.35, ankle: 0.35 },
  },

  // 하체 — 힌지 계열
  {
    id: 'sumo-deadlift', name: '스모 데드리프트', nameEn: 'Sumo Deadlift',
    equipment: 'barbell', pattern: 'hinge', increment: 5,
    contribution: { glutes: 1, quads: 0.6, hamstrings: 0.7, back: 0.6, traps: 0.4, forearms: 0.5 },
    jointStress: { lowBack: 0.8, hip: 0.7, knee: 0.4, wrist: 0.3 },
  },
  {
    id: 'stiff-leg-deadlift', name: '스티프 레그 데드리프트', nameEn: 'Stiff-Leg Deadlift',
    equipment: 'barbell', pattern: 'hinge', increment: 2.5,
    contribution: { hamstrings: 1, glutes: 0.7, back: 0.4, forearms: 0.4 },
    jointStress: { lowBack: 0.85, hip: 0.5 },
  },
  {
    id: 'good-morning', name: '굿모닝', nameEn: 'Good Morning',
    equipment: 'barbell', pattern: 'hinge', increment: 2.5,
    contribution: { hamstrings: 1, glutes: 0.6, back: 0.25 },
    jointStress: { lowBack: 0.9, hip: 0.5 },
  },
  {
    id: 'cable-pull-through', name: '케이블 풀스루', nameEn: 'Cable Pull-Through',
    equipment: 'cable', pattern: 'hinge', increment: 2.5,
    contribution: { glutes: 1, hamstrings: 0.6 },
    jointStress: { lowBack: 0.3, hip: 0.35 },
  },
  {
    id: 'seated-leg-curl', name: '시티드 레그컬', nameEn: 'Seated Leg Curl',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { hamstrings: 1, calves: 0.25 },
    jointStress: { knee: 0.35 },
  },
  {
    id: 'machine-hip-thrust', name: '머신 힙 쓰러스트', nameEn: 'Machine Hip Thrust',
    equipment: 'machine', pattern: 'hinge', increment: 5,
    contribution: { glutes: 1, hamstrings: 0.5 },
    jointStress: { hip: 0.3, lowBack: 0.15 },
  },

  // 종아리 · 코어 · 전완
  {
    id: 'seated-calf-raise', name: '시티드 카프레이즈', nameEn: 'Seated Calf Raise',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { calves: 1 },
    jointStress: { ankle: 0.35, knee: 0.2 },
  },
  {
    id: 'leg-press-calf-raise', name: '레그프레스 카프레이즈', nameEn: 'Leg Press Calf Raise',
    equipment: 'machine', pattern: 'isolation', increment: 10,
    contribution: { calves: 1 },
    jointStress: { ankle: 0.4, knee: 0.2 },
  },
  {
    id: 'ab-wheel-rollout', name: '앱 휠 롤아웃', nameEn: 'Ab Wheel Rollout',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 1, back: 0.3, triceps: 0.25 },
    jointStress: { lowBack: 0.45, shoulder: 0.35 },
  },
  {
    id: 'side-plank', name: '사이드 플랭크', nameEn: 'Side Plank',
    equipment: 'bodyweight', pattern: 'core', increment: 0, measure: 'seconds',
    contribution: { abs: 0.9, glutes: 0.3 },
    jointStress: { shoulder: 0.3, lowBack: 0.15 },
  },
  {
    id: 'dead-bug', name: '데드버그', nameEn: 'Dead Bug',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.8 },
    jointStress: { lowBack: 0.1 },
  },
  {
    id: 'wrist-curl', name: '리스트 컬', nameEn: 'Wrist Curl',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { forearms: 1 },
    jointStress: { wrist: 0.4, elbow: 0.15 },
  },
  {
    id: 'farmers-walk', name: '파머스 워크', nameEn: "Farmer's Walk",
    equipment: 'dumbbell', pattern: 'carry', increment: 2,
    contribution: { forearms: 1, traps: 0.7, abs: 0.5, glutes: 0.3 },
    jointStress: { wrist: 0.35, shoulder: 0.25, lowBack: 0.3 },
  },

  /*
   * ── 머신 (3차) ────────────────────────────────────────────
   *
   * 실제 헬스장 기구 목록을 받아 보니 빠진 머신이 여럿이었다. 기구를
   * 켜도 할 종목이 없으면 켠 의미가 없다 — 기구 하나에 종목 하나씩
   * 붙인다.
   */
  {
    id: 'machine-incline-chest-press',
    name: '인클라인 체스트프레스 머신', nameEn: 'Incline Machine Chest Press',
    equipment: 'machine', pattern: 'horizontalPush', increment: 5,
    // 윗가슴 쪽으로 각도가 서서 전면 삼각근이 평평한 머신보다 더 들어간다.
    contribution: { chest: 1, frontDelt: 0.55, triceps: 0.4 },
    jointStress: { shoulder: 0.45, elbow: 0.25 },
  },
  {
    id: 'machine-high-row',
    name: '하이 로우 머신', nameEn: 'Machine High Row',
    equipment: 'machine', pattern: 'horizontalPull', increment: 5,
    // 위에서 아래로 당겨서 광배가 주동근이고 등 위쪽이 같이 쓰인다.
    contribution: { back: 1, biceps: 0.45, rearDelt: 0.4, traps: 0.3 },
    jointStress: { shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 'machine-rear-delt-raise',
    name: '리어델트 머신 (벤트오버 레터럴)', nameEn: 'Machine Rear Delt Raise',
    equipment: 'machine', pattern: 'isolation', increment: 2.5,
    contribution: { rearDelt: 1, traps: 0.35 },
    jointStress: { shoulder: 0.2 },
  },
  {
    id: 'v-squat',
    name: '브이 스쿼트', nameEn: 'V-Squat',
    equipment: 'machine', pattern: 'squat', increment: 10,
    // 핵 스쿼트와 같은 계열이다. 어깨 패드에 실려서 허리 부담이 적다.
    contribution: { quads: 1, glutes: 0.55, hamstrings: 0.1 },
    jointStress: { knee: 0.65, lowBack: 0.15, hip: 0.35, ankle: 0.35 },
  },
  {
    id: 'machine-triceps-dip',
    name: '머신 딥스 (삼두)', nameEn: 'Seated Dip Machine',
    equipment: 'machine', pattern: 'verticalPush', increment: 5,
    // 맨몸 딥스와 달리 앉아서 밀어 내려서 어깨가 앞으로 덜 끌려간다.
    contribution: { triceps: 1, chest: 0.35, frontDelt: 0.25 },
    jointStress: { shoulder: 0.4, elbow: 0.45 },
  },
  {
    id: 'machine-preacher-curl',
    name: '머신 프리처 컬', nameEn: 'Machine Preacher Curl',
    equipment: 'machine', pattern: 'isolation', increment: 2.5,
    contribution: { biceps: 1, forearms: 0.2 },
    jointStress: { elbow: 0.4, wrist: 0.15 },
  },

  /*
   * ── 국내 헬스장에 흔한 기구 (4차) ─────────────────────────
   *
   * 실제 헬스장을 돌면 카탈로그에 없던 기구가 계속 나온다. 특히 하체·
   * 엉덩이 머신(어브덕션, 킥백, 펜듈럼, 벨트 스쿼트)은 요즘 국내
   * 헬스장의 기본인데 비어 있었다.
   */
  {
    id: 'kettlebell-swing', name: '케틀벨 스윙', nameEn: 'Kettlebell Swing',
    equipment: 'dumbbell', pattern: 'hinge', increment: 4,
    contribution: { glutes: 0.6, hamstrings: 0.6, back: 0.3, abs: 0.3 },
    jointStress: { lowBack: 0.6, hip: 0.3, shoulder: 0.2 },
  },
  {
    id: 'decline-sit-up', name: '디클라인 싯업', nameEn: 'Decline Sit-Up',
    equipment: 'bodyweight', pattern: 'core', increment: 2.5,
    contribution: { abs: 1 },
    jointStress: { lowBack: 0.35, neck: 0.2 },
  },
  {
    id: 'machine-hip-abduction', name: '힙 어브덕션 (아웃타이)', nameEn: 'Hip Abduction Machine',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    // 중둔근이다. 엉덩이 볼륨으로 센다.
    contribution: { glutes: 0.6 },
    jointStress: { hip: 0.25 },
  },
  {
    id: 'machine-hip-adduction', name: '힙 어덕션 (이너타이)', nameEn: 'Hip Adduction Machine',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    /*
     * 내전근은 따로 세는 근육군이 없다. 대내전근이 엉덩이를 펴는 데 조금
     * 거들 뿐이라 엉덩이 세트로는 거의 치지 않는다 — 크게 얹으면 엉덩이
     * 처방이 이 종목으로 채워진다.
     */
    contribution: { glutes: 0.15 },
    jointStress: { hip: 0.3, knee: 0.1 },
  },
  {
    id: 'machine-glute-kickback', name: '글루트 킥백 머신', nameEn: 'Glute Kickback Machine',
    equipment: 'machine', pattern: 'isolation', increment: 5, unilateral: true,
    contribution: { glutes: 1, hamstrings: 0.3 },
    jointStress: { lowBack: 0.2, hip: 0.3 },
  },
  {
    id: 'pendulum-squat', name: '펜듈럼 스쿼트', nameEn: 'Pendulum Squat',
    equipment: 'machine', pattern: 'squat', increment: 10,
    // 진자처럼 호를 그려서 무릎이 많이 나가고 대퇴사두에 몰린다.
    contribution: { quads: 1, glutes: 0.45 },
    jointStress: { knee: 0.65, hip: 0.3, lowBack: 0.1 },
  },
  {
    id: 'belt-squat', name: '벨트 스쿼트', nameEn: 'Belt Squat',
    equipment: 'machine', pattern: 'squat', increment: 10,
    // 허리에 바를 지지 않는다. 허리 아픈 사람의 스쿼트 대안이다.
    contribution: { quads: 1, glutes: 0.6, hamstrings: 0.1 },
    jointStress: { knee: 0.55, hip: 0.35, lowBack: 0.05 },
  },
  {
    id: 'trap-bar-deadlift', name: '트랩바 데드리프트', nameEn: 'Trap Bar Deadlift',
    equipment: 'barbell', pattern: 'hinge', increment: 5,
    // 몸 안에 서서 드니 허리 부담이 컨벤셔널보다 적고 무릎이 더 쓰인다.
    contribution: { glutes: 1, quads: 0.6, hamstrings: 0.5, back: 0.4, traps: 0.4 },
    jointStress: { lowBack: 0.7, hip: 0.4, knee: 0.4 },
  },
  {
    id: 'glute-ham-raise', name: '글루트 햄 레이즈', nameEn: 'Glute Ham Raise',
    equipment: 'bodyweight', pattern: 'isolation', increment: 2.5,
    contribution: { hamstrings: 1, glutes: 0.5 },
    jointStress: { knee: 0.4, lowBack: 0.2 },
  },
  {
    id: 'machine-crunch', name: '앱 크런치 머신', nameEn: 'Ab Crunch Machine',
    equipment: 'machine', pattern: 'core', increment: 5,
    contribution: { abs: 1 },
    jointStress: { lowBack: 0.25, neck: 0.1 },
  },
  {
    id: 'torso-rotation', name: '토르소 로테이션', nameEn: 'Torso Rotation Machine',
    equipment: 'machine', pattern: 'core', increment: 5,
    contribution: { abs: 0.8 },
    jointStress: { lowBack: 0.45 },
  },
  {
    id: 'machine-triceps-extension', name: '머신 트라이셉 익스텐션', nameEn: 'Machine Triceps Extension',
    equipment: 'machine', pattern: 'isolation', increment: 5,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.4 },
  },
  {
    id: 'captains-chair-knee-raise', name: '니 레이즈 (캡틴 체어)', nameEn: "Captain's Chair Knee Raise",
    equipment: 'bodyweight', pattern: 'core', increment: 2.5,
    // 등을 받치고 팔꿈치로 버티니 행잉보다 쉽고 악력이 안 든다.
    contribution: { abs: 1 },
    jointStress: { lowBack: 0.25, shoulder: 0.15 },
  },

  /*
   * 덤벨만 있는 곳(집 · 작은 헬스장)에서도 등 · 뒤허벅지 · 종아리 · 후면 어깨를 채운다.
   * 전에는 벤치가 없으면 덤벨로 할 등 운동이 하나도 없어서, 홈짐 프로그램에 등과
   * 뒤허벅지가 통째로 빠지고 프론트 레이즈가 메인 자리에 들어갔다.
   */
  {
    id: 'dumbbell-romanian-deadlift', name: '덤벨 루마니안 데드리프트', nameEn: 'Dumbbell Romanian Deadlift',
    equipment: 'dumbbell', pattern: 'hinge', increment: 2,
    // 바벨보다 가볍게 다루고 덤벨이 몸 옆으로 내려가 허리 부담이 덜하다
    contribution: { hamstrings: 1, glutes: 0.8, back: 0.3, forearms: 0.4 },
    jointStress: { lowBack: 0.75, hip: 0.4, knee: 0.15 },
  },
  {
    id: 'dumbbell-bent-over-row', name: '덤벨 벤트오버 로우', nameEn: 'Dumbbell Bent-Over Row',
    equipment: 'dumbbell', pattern: 'horizontalPull', increment: 2,
    contribution: { back: 1, rearDelt: 0.5, biceps: 0.4, traps: 0.4, hamstrings: 0.25 },
    jointStress: { lowBack: 0.7, shoulder: 0.3, elbow: 0.3 },
  },
  {
    id: 'dumbbell-calf-raise', name: '덤벨 카프레이즈', nameEn: 'Dumbbell Calf Raise',
    equipment: 'dumbbell', pattern: 'isolation', increment: 2, unilateral: true,
    contribution: { calves: 1 },
    jointStress: { ankle: 0.4 },
  },
  {
    id: 'dumbbell-rear-delt-fly', name: '덤벨 리어델트 플라이', nameEn: 'Dumbbell Rear Delt Fly',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { rearDelt: 1, traps: 0.3 },
    jointStress: { shoulder: 0.25, lowBack: 0.25 },
  },
  {
    id: 'dumbbell-floor-press', name: '덤벨 플로어 프레스', nameEn: 'Dumbbell Floor Press',
    equipment: 'dumbbell', pattern: 'horizontalPush', increment: 2,
    // 바닥이 가동 범위를 끊어 벤치프레스보다 가슴이 덜 늘어나고 삼두를 더 쓴다
    contribution: { chest: 0.85, triceps: 0.6, frontDelt: 0.4 },
    jointStress: { shoulder: 0.35, elbow: 0.35, wrist: 0.3 },
  },
  {
    id: 'standing-dumbbell-press', name: '스탠딩 덤벨 숄더프레스', nameEn: 'Standing Dumbbell Shoulder Press',
    equipment: 'dumbbell', pattern: 'verticalPush', increment: 2,
    contribution: { frontDelt: 1, sideDelt: 0.5, triceps: 0.4, abs: 0.25 },
    jointStress: { shoulder: 0.65, lowBack: 0.3, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'dumbbell-overhead-extension', name: '덤벨 오버헤드 익스텐션', nameEn: 'Dumbbell Overhead Triceps Extension',
    equipment: 'dumbbell', pattern: 'isolation', increment: 2,
    contribution: { triceps: 1 },
    jointStress: { elbow: 0.5, shoulder: 0.4 },
  },

  /*
   * 5차 — 집 · 아파트 헬스장에서 빠지던 것. 맨몸 · 밴드만으로도 등 · 어깨 · 종아리를 하고,
   * 덤벨만으로도 엉덩이 · 가슴 고립을 하고, 처음 하는 사람이 바닥 푸시업 대신 시작할 자리.
   */
  {
    id: 'dumbbell-curl', name: '덤벨 컬', nameEn: 'Dumbbell Curl',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { biceps: 1, forearms: 0.3 },
    jointStress: { elbow: 0.3, wrist: 0.2 },
  },
  {
    id: 'incline-push-up', name: '인클라인 푸시업', nameEn: 'Incline Push-Up',
    equipment: 'bodyweight', pattern: 'horizontalPush', increment: 0,
    contribution: { chest: 0.75, triceps: 0.45, frontDelt: 0.35, abs: 0.15 },
    jointStress: { shoulder: 0.3, wrist: 0.45, elbow: 0.25 },
  },
  {
    id: 'bodyweight-squat', name: '맨몸 스쿼트', nameEn: 'Bodyweight Squat',
    equipment: 'bodyweight', pattern: 'squat', increment: 0,
    contribution: { quads: 0.85, glutes: 0.5, abs: 0.15 },
    jointStress: { knee: 0.35, hip: 0.25, ankle: 0.3 },
  },
  {
    id: 'single-leg-calf-raise', name: '한발 카프레이즈', nameEn: 'Single-Leg Calf Raise',
    equipment: 'bodyweight', pattern: 'isolation', increment: 0, unilateral: true,
    contribution: { calves: 1 },
    jointStress: { ankle: 0.35 },
  },
  {
    id: 'band-row', name: '밴드 로우', nameEn: 'Band Row',
    equipment: 'band', pattern: 'horizontalPull', increment: 0,
    contribution: { back: 0.9, biceps: 0.45, rearDelt: 0.4, traps: 0.3 },
    jointStress: { shoulder: 0.2, elbow: 0.2, lowBack: 0.15 },
  },
  {
    id: 'band-pull-apart', name: '밴드 풀 어파트', nameEn: 'Band Pull-Apart',
    equipment: 'band', pattern: 'isolation', increment: 0,
    contribution: { rearDelt: 0.9, traps: 0.4, back: 0.2 },
    jointStress: { shoulder: 0.15 },
  },
  {
    id: 'band-lateral-raise', name: '밴드 레터럴 레이즈', nameEn: 'Band Lateral Raise',
    equipment: 'band', pattern: 'isolation', increment: 0,
    contribution: { sideDelt: 0.9, traps: 0.2 },
    jointStress: { shoulder: 0.3 },
  },
  {
    id: 'dumbbell-hip-thrust', name: '덤벨 힙 쓰러스트', nameEn: 'Dumbbell Hip Thrust',
    equipment: 'dumbbell', pattern: 'hinge', increment: 2,
    contribution: { glutes: 1, hamstrings: 0.45, quads: 0.2 },
    jointStress: { hip: 0.35, lowBack: 0.2, knee: 0.15 },
  },
  {
    id: 'dumbbell-reverse-lunge', name: '덤벨 리버스 런지', nameEn: 'Dumbbell Reverse Lunge',
    equipment: 'dumbbell', pattern: 'lunge', increment: 2, unilateral: true,
    contribution: { quads: 0.8, glutes: 0.75, hamstrings: 0.3 },
    jointStress: { knee: 0.35, hip: 0.3 },
  },
  {
    id: 'dumbbell-sumo-squat', name: '덤벨 스모 스쿼트', nameEn: 'Dumbbell Sumo Squat',
    equipment: 'dumbbell', pattern: 'squat', increment: 2,
    contribution: { quads: 0.75, glutes: 0.7, abs: 0.2 },
    jointStress: { knee: 0.4, hip: 0.4, lowBack: 0.2 },
  },
  {
    id: 'cable-glute-kickback', name: '케이블 글루트 킥백', nameEn: 'Cable Glute Kickback',
    equipment: 'cable', pattern: 'isolation', increment: 2.5, unilateral: true,
    contribution: { glutes: 0.9, hamstrings: 0.25 },
    jointStress: { lowBack: 0.2, hip: 0.25 },
  },
  {
    id: 'dumbbell-fly', name: '덤벨 플라이', nameEn: 'Dumbbell Fly',
    equipment: 'dumbbell', pattern: 'isolation', increment: 1,
    contribution: { chest: 1, frontDelt: 0.3 },
    jointStress: { shoulder: 0.55, elbow: 0.15 },
  },
  {
    id: 'smith-incline-press', name: '스미스 인클라인 프레스', nameEn: 'Smith Machine Incline Press',
    equipment: 'smith', pattern: 'horizontalPush', increment: 2.5,
    contribution: { chest: 0.9, frontDelt: 0.7, triceps: 0.5 },
    jointStress: { shoulder: 0.7, elbow: 0.35, wrist: 0.35 },
  },
  {
    id: 'smith-shoulder-press', name: '스미스 숄더프레스', nameEn: 'Smith Machine Shoulder Press',
    equipment: 'smith', pattern: 'verticalPush', increment: 2.5,
    contribution: { frontDelt: 1, sideDelt: 0.45, triceps: 0.5 },
    jointStress: { shoulder: 0.65, elbow: 0.3, wrist: 0.3 },
  },
  {
    id: 'crunch', name: '크런치', nameEn: 'Crunch',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.9 },
    jointStress: { lowBack: 0.15, neck: 0.25 },
  },
  /*
   * 매트 하나뿐인 초보의 바닥 종목 — 이것들이 없어서 상체 날이 인클라인 푸시업 · 데드버그 두 종목으로 끝났다.
   * 무릎 푸시업은 바닥 푸시업 전 단계(무릎을 대서 드는 체중이 줄어든다), 버드독은 몸통을 흔들리지 않게 잡는
   * 힘과 허리 뒤쪽, 슈퍼맨은 엎드려 등 위아래를 같이 쓴다.
   */
  {
    id: 'knee-push-up', name: '무릎 푸시업', nameEn: 'Knee Push-Up',
    equipment: 'bodyweight', pattern: 'horizontalPush', increment: 0,
    contribution: { chest: 0.75, triceps: 0.45, frontDelt: 0.35, abs: 0.1 },
    jointStress: { shoulder: 0.3, wrist: 0.5, elbow: 0.25, knee: 0.1 },
  },
  {
    id: 'bird-dog', name: '버드독', nameEn: 'Bird Dog',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.6, glutes: 0.4, back: 0.25 },
    jointStress: { lowBack: 0.1, wrist: 0.2, knee: 0.1 },
  },
  {
    id: 'superman', name: '슈퍼맨', nameEn: 'Superman',
    equipment: 'bodyweight', pattern: 'isolation', increment: 0,
    contribution: { back: 0.5, glutes: 0.4, rearDelt: 0.3, hamstrings: 0.25 },
    jointStress: { lowBack: 0.25, neck: 0.1 },
  },
  /*
   * 맨몸 숨찬 동작 — 매트뿐인 집의 마무리 운동이 맨몸 스쿼트 · 글루트 브릿지 · 플랭크로만 돌던 것을 넓힌다.
   * 근력 프로그램에는 넣지 않는다(CONDITIONING_ONLY) — 무게를 올릴 수 없고, 시간을 재며 할 때 쓰는 동작이다.
   */
  {
    id: 'mountain-climber', name: '마운틴 클라이머', nameEn: 'Mountain Climber',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.6, quads: 0.35, frontDelt: 0.3, chest: 0.2 },
    jointStress: { wrist: 0.45, shoulder: 0.3, hip: 0.25, knee: 0.2 },
  },
  {
    id: 'jumping-jack', name: '점핑 잭', nameEn: 'Jumping Jack',
    equipment: 'bodyweight', pattern: 'squat', increment: 0,
    contribution: { calves: 0.5, quads: 0.3, glutes: 0.3, sideDelt: 0.25 },
    jointStress: { ankle: 0.45, knee: 0.4 },
  },
  {
    id: 'step-back-burpee', name: '스텝백 버피', nameEn: 'Step-Back Burpee',
    equipment: 'bodyweight', pattern: 'squat', increment: 0,
    contribution: { quads: 0.6, glutes: 0.4, chest: 0.35, abs: 0.3, frontDelt: 0.2, triceps: 0.2 },
    jointStress: { wrist: 0.4, knee: 0.3, shoulder: 0.3, lowBack: 0.2 },
  },
  {
    id: 'squat-jump', name: '스쿼트 점프', nameEn: 'Squat Jump',
    equipment: 'bodyweight', pattern: 'squat', increment: 0,
    contribution: { quads: 0.8, glutes: 0.55, calves: 0.35, abs: 0.1 },
    jointStress: { knee: 0.5, ankle: 0.45, hip: 0.25 },
  },
  {
    id: 'bear-crawl', name: '베어 크롤', nameEn: 'Bear Crawl',
    equipment: 'bodyweight', pattern: 'core', increment: 0,
    contribution: { abs: 0.55, frontDelt: 0.4, quads: 0.35, triceps: 0.2 },
    jointStress: { wrist: 0.45, shoulder: 0.35, knee: 0.2 },
  },
  /*
   * 6차 — 한국 헬스장 · PT 스튜디오에 흔한데 빠져 있던 것.
   * TRX(매달린 띠)는 PT 스튜디오 · 회사 헬스장의 단골이다. 몸을 기울인 각도로 세기를 정한다 — 발을 앞으로
   * 옮길수록(몸을 더 눕힐수록) 무겁다. 맨몸 종목처럼 무게 숫자가 없다.
   * 스미스 힙 쓰러스트 · 스플릿 스쿼트는 바벨 · 랙이 없고 스미스만 있는 아파트 헬스장의 엉덩이 · 하체 종목이다.
   * 덤벨 풀오버는 "그거 없어요?" 소리를 가장 많이 듣던 덤벨 종목 — 가슴과 등 옆을 같이 늘였다 모은다.
   */
  {
    id: 'trx-row', name: 'TRX 로우', nameEn: 'TRX Row',
    equipment: 'bodyweight', pattern: 'horizontalPull', increment: 0,
    contribution: { back: 0.85, biceps: 0.5, rearDelt: 0.45, abs: 0.2 },
    jointStress: { shoulder: 0.25, elbow: 0.3, wrist: 0.15 },
  },
  {
    id: 'trx-chest-press', name: 'TRX 체스트 프레스', nameEn: 'TRX Chest Press',
    equipment: 'bodyweight', pattern: 'horizontalPush', increment: 0,
    contribution: { chest: 0.75, triceps: 0.5, frontDelt: 0.45, abs: 0.3 },
    jointStress: { shoulder: 0.5, elbow: 0.3, wrist: 0.25 },
  },
  {
    id: 'smith-hip-thrust', name: '스미스 힙 쓰러스트', nameEn: 'Smith Machine Hip Thrust',
    equipment: 'smith', pattern: 'hinge', increment: 2.5,
    contribution: { glutes: 1, hamstrings: 0.45, quads: 0.2 },
    jointStress: { hip: 0.35, lowBack: 0.2, knee: 0.2 },
  },
  {
    id: 'smith-split-squat', name: '스미스 스플릿 스쿼트', nameEn: 'Smith Machine Split Squat',
    equipment: 'smith', pattern: 'lunge', increment: 2.5, unilateral: true,
    contribution: { quads: 0.9, glutes: 0.8, hamstrings: 0.3 },
    jointStress: { knee: 0.55, hip: 0.4, ankle: 0.35, lowBack: 0.2 },
  },
  {
    id: 'dumbbell-pullover', name: '덤벨 풀오버', nameEn: 'Dumbbell Pullover',
    equipment: 'dumbbell', pattern: 'isolation', increment: 2,
    contribution: { chest: 0.65, back: 0.6, triceps: 0.25 },
    jointStress: { shoulder: 0.6, elbow: 0.2, lowBack: 0.1 },
  },
  /*
   * 7차 — 서킷 · 초보 하체에서 빠져 있던 것.
   * 덤벨 푸시프레스는 무릎을 살짝 굽혔다 다리로 튕겨 머리 위로 미는 프레스 — 다리가 도와 스탠딩 덤벨 프레스보다 조금
   * 무겁게 들고, 서킷의 미는 자리에서 숨도 찬다. 다리 반동을 맞추는 동작이라 중급부터.
   * 케틀벨 데드리프트는 두 발 사이에 둔 케틀벨 하나를 두 손으로 드는 힌지 — 바벨 없이, 허리를 다치기 쉬운 처음에도
   * 엉덩이를 뒤로 접는 법을 배운다. 스윙(튕기기)과 달리 천천히 든다.
   * 보조 딥스는 어시스트 머신(풀업 · 딥스 겸용)의 무릎 패드가 몸을 들어 주는 딥스 — 맨몸 딥스를 한 개도 못 하는 처음에도
   * 가슴 · 팔 뒤쪽을 민다. 숫자는 기계가 들어 주는 몫이다(어시스트 풀업과 같다).
   */
  {
    id: 'dumbbell-push-press', name: '덤벨 푸시프레스', nameEn: 'Dumbbell Push Press',
    equipment: 'dumbbell', pattern: 'verticalPush', increment: 2,
    contribution: { frontDelt: 1, triceps: 0.55, sideDelt: 0.4, quads: 0.3, glutes: 0.2, abs: 0.15 },
    jointStress: { shoulder: 0.65, elbow: 0.3, wrist: 0.3, lowBack: 0.25, knee: 0.2 },
  },
  {
    id: 'kettlebell-deadlift', name: '케틀벨 데드리프트', nameEn: 'Kettlebell Deadlift',
    equipment: 'dumbbell', pattern: 'hinge', increment: 4,
    contribution: { glutes: 0.85, hamstrings: 0.75, quads: 0.35, back: 0.35, forearms: 0.3 },
    jointStress: { lowBack: 0.4, hip: 0.3, knee: 0.25 },
  },
  {
    id: 'assisted-dip', name: '보조 딥스', nameEn: 'Assisted Dip',
    equipment: 'machine', pattern: 'horizontalPush', increment: 5,
    contribution: { chest: 0.85, triceps: 0.8, frontDelt: 0.4 },
    jointStress: { shoulder: 0.55, elbow: 0.4, wrist: 0.3 },
  },
]

/** 시간을 재는 마무리 운동에만 쓰는 맨몸 동작 — 근력 프로그램 · 대체 종목 후보에는 넣지 않는다. */
export const CONDITIONING_ONLY: ReadonlySet<string> = new Set([
  'mountain-climber', 'jumping-jack', 'step-back-burpee', 'squat-jump', 'bear-crawl',
]);

/** 뛰는 동작 — 초보의 처음 두 주 · 무릎이나 발목이 아프다고 한 날에는 넣지 않는다. */
export const JUMP_MOVES: ReadonlySet<string> = new Set(['jumping-jack', 'squat-jump']);

/**
 * 바닥에서 무겁게 드는 데드리프트. 반복 상한(4~6회)과 남길 여유(2개 이상)를 따로 둔다 —
 * 10회짜리 데드리프트를 실패 가까이 밀면 뒤 반복에서 허리가 먼저 무너진다.
 */
export const HEAVY_PULLS: ReadonlySet<string> = new Set(['conventional-deadlift', 'sumo-deadlift', 'trap-bar-deadlift']);

/** 무거운 데드리프트에 남길 최소 여유(RIR) */
export const HEAVY_PULL_MIN_RIR = 2;

/**
 * 도와주는 기계 — 숫자가 무게가 아니라 "도움"이다(어시스트 풀업 · 딥스). 스택 숫자가 클수록 기계가 몸을 더 들어 줘서
 * 쉬워진다. 그래서 진행은 거꾸로 — 잘되면 도움을 줄이고, 안 되면 늘린다. 기록의 weightKg에는 고른 도움(스택 숫자)이
 * 그대로 들어간다. 힘(추정 1RM)을 잴 때는 체중 − 도움을 쓰고, 체중을 모르면 뺀다(liftedKg).
 */
export const ASSISTED: ReadonlySet<string> = new Set(['assisted-pull-up', 'assisted-dip']);

/**
 * 도와주는 기계 종목인가 — 숫자가 작을수록 어렵다. 종목 대신 id를 줘도 된다.
 * 직접 만든 운동은 비슷한 운동(baseId)을 따른다 — 어시스트 풀업을 고른 운동은 숫자가 도움이다.
 */
export function isAssisted(exercise: Pick<Exercise, 'id'> | string | null | undefined): boolean {
  if (!exercise) return false;
  const id = typeof exercise === 'string' ? exercise : exercise.id;
  if (ASSISTED.has(id)) return true;
  if (!isCustomId(id)) return false;
  const base = (typeof exercise !== 'string' && (exercise as Exercise).baseId) || CUSTOM.get(id)?.baseId;
  return Boolean(base && ASSISTED.has(base));
}

/**
 * 그 세트에서 실제로 든 무게 — 힘을 잴 때 쓴다. 보통은 적은 무게 그대로, 도와주는 기계는 체중 − 도움.
 * 도와주는 기계인데 체중을 모르면 null — 힘 추정 · 기록 비교에서 뺀다(도움 30kg을 "30kg 들었다"로 세면 거꾸로다).
 */
export function liftedKg(set: { exerciseId: string; weightKg: number }, bodyweightKg?: number | null): number | null {
  if (!isAssisted(set.exerciseId)) return set.weightKg;
  if (!bodyweightKg || bodyweightKg <= 0) return null;
  return Math.max(0, bodyweightKg - Math.max(0, set.weightKg));
}

const BY_ID = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]));

/* ── 직접 만든 운동 ─────────────────────────────── */

/** 직접 만든 운동 id의 머리 — 카탈로그 id는 이걸로 시작하지 않는다. */
export const CUSTOM_ID_PREFIX = 'custom-';

/**
 * 지금 이 폰에 있는 직접 만든 운동(지운 것 포함 — 기록이 이름을 찾는다). 앱이 불러올 때 · 바꿀 때
 * setCustomExercises로 채운다. 엔진 어디서 id로 찾든(exerciseById) 같은 운동이 나온다.
 */
const CUSTOM = new Map<string, Exercise>();

/** 직접 만든 운동 id인가 — 모양만 본다(지금 있는지는 exerciseById). */
export function isCustomId(id: unknown): id is string {
  return typeof id === 'string' && id.startsWith(CUSTOM_ID_PREFIX);
}

/** 직접 만든 운동 목록을 바꿔 건다 — 앞에 건 것은 버린다. custom- id가 아닌 것은 넣지 않는다. */
export function setCustomExercises(list: readonly Exercise[] | null | undefined): void {
  CUSTOM.clear();
  for (const exercise of list ?? []) {
    if (exercise && isCustomId(exercise.id) && !BY_ID.has(exercise.id)) CUSTOM.set(exercise.id, exercise);
  }
}

/** 지금 걸린 직접 만든 운동(지운 것 포함). */
export function registeredCustomExercises(): Exercise[] {
  return [...CUSTOM.values()];
}

/** 카탈로그 종목만 — 직접 만든 운동은 안 찾는다(비슷한 운동 · 기본 운동을 고를 때). */
export function catalogExerciseById(id: string): Exercise | undefined {
  return BY_ID.get(id);
}

/** id로 종목을 찾는다 — 카탈로그, 없으면 직접 만든 운동. 둘 다 없으면 undefined(지운 운동 · 예전 판 종목). */
export function exerciseById(id: string): Exercise | undefined {
  return BY_ID.get(id) ?? CUSTOM.get(id);
}

/** 기록에 이름이 없을 때(정의를 잃은 직접 만든 운동 · 예전 판 종목) 보여 주는 이름. */
export const MISSING_EXERCISE_NAME = '지운 운동';

/** 화면에 쓰는 종목 이름 — 맵에서, 없으면 카탈로그 · 직접 만든 운동, 그것도 없으면 "지운 운동". */
export function exerciseLabel(id: string, index?: ReadonlyMap<string, Exercise>): string {
  return index?.get(id)?.name ?? exerciseById(id)?.name ?? MISSING_EXERCISE_NAME;
}

/** 조회 맵을 만든다 — 카탈로그 + 지금 걸린 직접 만든 운동 + extra. */
export function buildExerciseIndex(extra: readonly Exercise[] = []): Map<string, Exercise> {
  const index = new Map(BY_ID);
  for (const exercise of CUSTOM.values()) index.set(exercise.id, exercise);
  for (const exercise of extra) index.set(exercise.id, exercise);
  return index;
}

export interface ExerciseFilter {
  muscle?: MuscleGroup;
  /** 기본 0.5 — 주동근으로 쓰는 종목만 찾고 싶으면 1로 올린다. */
  minContribution?: number;
  pattern?: MovementPattern;
  /** 헬스장에 있는 기구만 남긴다. */
  availableEquipment?: readonly Exercise['equipment'][];
  /** 이 관절들에 스트레스가 임계 이상인 종목을 제외한다. */
  avoidJoints?: readonly { joint: Joint; maxStress: number }[];
}

export function findExercises(
  filter: ExerciseFilter,
  pool: readonly Exercise[] = EXERCISES,
): Exercise[] {
  const minContribution = filter.minContribution ?? 0.5;

  return pool.filter((exercise) => {
    if (filter.muscle && (exercise.contribution[filter.muscle] ?? 0) < minContribution) return false;
    if (filter.pattern && exercise.pattern !== filter.pattern) return false;
    if (filter.availableEquipment && !filter.availableEquipment.includes(exercise.equipment)) return false;
    if (filter.avoidJoints) {
      for (const rule of filter.avoidJoints) {
        if ((exercise.jointStress[rule.joint] ?? 0) > rule.maxStress) return false;
      }
    }
    return true;
  });
}

/* ── 맨몸 · 밴드 ──────────────────────────────────────── */

/**
 * 원판이나 덤벨 무게를 고르지 않는 종목 — 맨몸과 밴드. 밴드는 무게 숫자가 없고 세기(색)만 있어서,
 * 무게 처방 · 워밍업 무게 · 휴식 계산에서 맨몸과 같은 쪽으로 다룬다.
 */
export function isUnloaded(exercise: Pick<Exercise, 'equipment'>): boolean {
  return exercise.equipment === 'bodyweight' || exercise.equipment === 'band';
}

/**
 * 반복이 아니라 버틴 시간(초)으로 세는 종목인가 — 플랭크 · 사이드 플랭크. 세트 기록의 reps가 초다.
 * 종목 대신 id를 줘도 된다(기록만 있을 때). 모르는 id면 반복 종목으로 본다.
 */
export function isTimed(exercise: Pick<Exercise, 'measure'> | string | null | undefined): boolean {
  const item = typeof exercise === 'string' ? exerciseById(exercise) : exercise;
  return Boolean(item && item.measure === 'seconds');
}

/** 세는 단위 — 버티는 종목은 '초', 나머지는 '회'. */
export function countUnit(exercise: Pick<Exercise, 'measure'> | string | null | undefined): '초' | '회' {
  return isTimed(exercise) ? '초' : '회';
}

/** "30초" · "10회" — 세트 기록 한 칸. */
export function countLabel(exercise: Pick<Exercise, 'measure'> | string | null | undefined, count: number): string {
  return `${Math.max(0, Math.round(count || 0))}${countUnit(exercise)}`;
}

/** "20~30초" · "8~12회" — 처방 범위. */
export function countRangeLabel(
  exercise: Pick<Exercise, 'measure'> | string | null | undefined,
  range: { min: number; max: number },
): string {
  const unit = countUnit(exercise);
  return range.min === range.max ? `${range.max}${unit}` : `${range.min}~${range.max}${unit}`;
}

/* ── 다르게 부르는 이름 ──────────────────────────────── */

/**
 * 헬스장에서 실제로 부르는 이름. 검색은 정식 이름만으로는 안 된다 — '사레레'를 치는 사람에게
 * '레터럴 레이즈'가 안 나오면 없는 종목인 줄 안다. 다른 종목인 것(무릎 푸시업 ≠ 인클라인 푸시업)은
 * 넣지 않는다.
 */
export const EXERCISE_AKA: Record<string, readonly string[]> = {
  'lateral-raise': ['사이드 레터럴 레이즈', '사레레', '사이드 레이즈'],
  'neutral-grip-pulldown': ['클로즈그립 랫풀다운', 'V바 랫풀다운'],
  'triceps-pushdown': ['케이블 푸시다운', '로프 푸시다운', '푸시다운', '삼두 푸시다운'],
  'seated-cable-row': ['케이블 로우'],
  'barbell-overhead-press': ['밀리터리 프레스', 'OHP', '밀프', '오버헤드 프레스'],
  'romanian-deadlift': ['RDL', '루마니안'],
  'hip-thrust': ['힙쓰'],
  'back-extension': ['백익', '하이퍼익스텐션'],
  'machine-hip-abduction': ['아웃타이'],
  'machine-hip-adduction': ['이너타이'],
  'barbell-curl': ['이지바 컬', 'EZ바 컬'],
  'face-pull': ['페이스풀'],
  // 새 종목
  'dumbbell-curl': ['덤벨컬', '바이셉스 컬', '이두 컬'],
  'incline-push-up': ['벤치 푸시업', '경사 푸시업', '쉬운 푸시업'],
  'bodyweight-squat': ['에어 스쿼트', '맨몸스쿼트'],
  'single-leg-calf-raise': ['맨몸 카프레이즈', '종아리 들기'],
  'band-row': ['밴드 시티드 로우', '고무줄 로우'],
  'band-pull-apart': ['밴드 벌리기'],
  'band-lateral-raise': ['밴드 사레레', '밴드 사이드 레이즈'],
  'dumbbell-hip-thrust': ['덤벨 힙쓰러스트', '힙쓰'],
  'dumbbell-reverse-lunge': ['덤벨 런지', '뒤로 런지'],
  'dumbbell-sumo-squat': ['와이드 스쿼트', '덤벨 와이드 스쿼트', '플리에 스쿼트'],
  'cable-glute-kickback': ['케이블 킥백', '힙 킥백'],
  'dumbbell-fly': ['플랫 덤벨 플라이', '덤벨플라이'],
  'smith-incline-press': ['스미스 인클라인', '스미스 인클라인 벤치프레스'],
  'smith-shoulder-press': ['스미스 오버헤드 프레스', '스미스 밀리터리 프레스'],
  'crunch': ['복근 크런치', '윗몸 말기'],
  'knee-push-up': ['니 푸시업', '무릎 대고 푸시업', '무릎 꿇고 푸시업'],
  'bird-dog': ['버드 독', '네발 팔다리 뻗기'],
  'superman': ['슈퍼맨 자세', '엎드려 팔다리 들기', '프론 백 익스텐션'],
  'mountain-climber': ['마운틴클라이머', '마운틴 클라이밍', '등산가 자세'],
  'jumping-jack': ['점핑잭', '팔벌려 뛰기', '팔 벌려 높이뛰기'],
  'step-back-burpee': ['스텝 백 버피', '노점프 버피', '걸어서 하는 버피'],
  'squat-jump': ['점프 스쿼트', '스쿼트점프'],
  'bear-crawl': ['베어크롤', '곰걸음', '곰 기어가기'],
  'plank': ['엘보 플랭크', '팔꿈치 플랭크'],
  // 6차
  'trx-row': ['티알엑스 로우', '서스펜션 로우', '스트랩 로우'],
  'trx-chest-press': ['TRX 푸시업', '서스펜션 체스트 프레스', '스트랩 체스트 프레스'],
  'smith-hip-thrust': ['스미스 힙쓰러스트', '스미스 힙쓰', '스미스머신 힙 쓰러스트'],
  'smith-split-squat': ['스미스 런지', '스미스 스플릿', '스미스머신 런지'],
  'dumbbell-pullover': ['풀오버', '덤벨 풀 오버', '덤벨풀오버'],
  // 턱걸이 — "턱걸이도 추가되어 있는 건가?" 이름(풀업 · 친업)은 그대로 두고 부르는 말로 찾게 한다
  'pull-up': ['턱걸이', '철봉'],
  'chin-up': ['언더그립 턱걸이', '친업'],
  'assisted-pull-up': ['보조 턱걸이', '어시스트 풀업'],
  // 7차
  'dumbbell-push-press': ['덤벨 푸쉬프레스', '푸시프레스', '푸쉬 프레스', '덤벨 푸시 프레스'],
  'kettlebell-deadlift': ['케틀벨 데드', '케틀벨데드리프트', 'KB 데드리프트'],
  'assisted-dip': ['어시스트 딥스', '어시스트 딥', '보조 딥', '머신 보조 딥스'],
  /*
   * 줄임말 — 헬스장에서 앞만 부르는 이름("벤치" · "데드" · "랫풀"). 그 말을 그대로 치면 이 종목이 맨 위에 온다
   * (exerciseQueryRank). 같은 줄임말을 두 종목에 걸지 않는다 — "벤치"는 바벨 벤치프레스 하나다. 직접 운동을 만들기
   * 전에 이걸로 먼저 찾게 해서, 있는 종목을 이름만 다르게 또 만드는 일을 줄인다.
   */
  'barbell-bench-press': ['벤치', '벤치프레스', '바벨 벤치', '플랫 벤치프레스'],
  'lat-pulldown': ['랫풀', '풀다운'],
  'leg-extension': ['레그 익스', '앉아서 다리 펴기'],
  'back-squat': ['스쿼트', '바벨 스쿼트', '바벨 백스쿼트'],
  'conventional-deadlift': ['데드', '데드리프트', '바벨 데드리프트'],
  'seated-dumbbell-press': ['덤벨 숄더프레스', '숄더프레스', '숄프'],
  'lying-leg-curl': ['레그컬', '누워서 레그컬'],
  'push-up': ['팔굽혀펴기', '엎드려 팔굽혀펴기'],
  'chest-dip': ['딥스', '딥', '평행봉 딥스'],
  'barbell-row': ['바벨로우', '벤트오버 로우', '벤트 오버 바벨 로우'],
  'standing-calf-raise': ['카프레이즈', '종아리 운동'],
  'incline-dumbbell-press': ['인클라인', '인클', '인클라인 덤벨 벤치'],
  'cable-fly': ['케이블 크로스오버', '크로스오버'],
  'pec-deck': ['펙덱', '체스트 플라이 머신', '버터플라이'],
  'hanging-leg-raise': ['레그레이즈', '매달려 다리 들기'],
  'barbell-shrug': ['슈러그', '바벨 쉬러그'],
  'goblet-squat': ['고블렛 스쿼트'],
  'walking-lunge': ['런지', '덤벨 워킹 런지'],
  'leg-press': ['다리 밀기'],
  'one-arm-dumbbell-row': ['덤벨 로우', '원암 로우', '한팔 덤벨 로우'],
};

/**
 * 찾을 때 쓰는 열쇠 — 띄어쓰기 · 가운뎃점 · 괄호 · 줄표를 지우고 소문자로('덤벨 컬'과 '덤벨컬'이 같은 말이다).
 * 둘 다 쓰는 표기도 하나로 — 푸쉬/푸시(쉬 → 시), 래터럴/레터럴(래 → 레), 렛풀/랫풀(렛 → 랫), 쓰러스트/스러스트(쓰 → 스).
 * 종목 이름과 검색어에 똑같이 걸므로 어느 쪽으로 적어도 맞는다.
 */
export function exerciseSearchKey(text: string): string {
  return (text ?? '').toLowerCase().replace(/[\s·()\-]/g, '')
    .replace(/쉬/g, '시').replace(/래/g, '레').replace(/렛/g, '랫').replace(/쓰/g, '스');
}

const searchKey = exerciseSearchKey;

/** 그 종목을 부르는 이름 전부 — 이름 · 영어 이름 · 다른 이름(EXERCISE_AKA). */
function namesOf(exercise: Pick<Exercise, 'id' | 'name' | 'nameEn'>): string[] {
  return [exercise.name, exercise.nameEn, ...(EXERCISE_AKA[exercise.id] ?? [])].filter((name) => typeof name === 'string' && name);
}

/** 검색어가 종목 이름 · 영어 이름 · 다른 이름 중 하나에 들어 있는가. 빈 검색어는 전부 맞는다. */
export function matchesExerciseQuery(exercise: Pick<Exercise, 'id' | 'name' | 'nameEn'>, query: string): boolean {
  return exerciseQueryRank(exercise, query) >= 0;
}

/**
 * 검색어가 얼마나 맞는가 — 0 이름(다른 이름)과 같다 · 1 이름이 그걸로 시작한다 · 2 이름 안에 들어 있다 · -1 안 맞는다.
 * 빈 검색어는 2(전부 맞되 순서는 그대로). "벤치"를 치면 바벨 벤치프레스(줄임말이 같다)가 덤벨 벤치프레스보다 먼저다.
 */
export function exerciseQueryRank(exercise: Pick<Exercise, 'id' | 'name' | 'nameEn'>, query: string): number {
  const want = searchKey(query);
  if (!want) return 2;
  let rank = -1;
  for (const name of namesOf(exercise)) {
    const key = searchKey(name);
    if (key === want) return 0;
    if (key.startsWith(want)) rank = rank < 0 ? 1 : Math.min(rank, 1);
    else if (key.includes(want) && rank < 0) rank = 2;
  }
  return rank;
}

/**
 * 이름 · 다른 이름의 찾기 열쇠 — 직접 만든 운동이 카탈로그와 겹치는지 볼 때(customExercises.ts). alias는 다른 이름(EXERCISE_AKA)
 * 이고, 한국어 · 영어 정식 이름은 아니다.
 */
export function exerciseNameKeys(exercise: Pick<Exercise, 'id' | 'name' | 'nameEn'>): { key: string; alias: boolean }[] {
  const out = [exercise.name, exercise.nameEn].filter(Boolean).map((name) => ({ key: searchKey(name), alias: false }));
  for (const name of EXERCISE_AKA[exercise.id] ?? []) out.push({ key: searchKey(name), alias: true });
  return out.filter((item) => item.key);
}
