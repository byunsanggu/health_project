import { EXERCISES } from './exercises.ts';
import { DEFAULT_GYM, type GymProfile, type LoadingSpec } from './gym.ts';
import { MUSCLE_GROUPS, MUSCLE_LABELS_KO } from './muscles.ts';
import type { Exercise, MuscleGroup } from './types.ts';

/**
 * 헬스장 기구 카탈로그.
 *
 * 온보딩에서 "내 헬스장에 있는 것"을 하나씩 켜면 종목이 열린다.
 * 종목 41개를 일일이 고르게 하면 아무도 끝까지 못 간다 — 기구 단위라야 한다.
 */
export type EquipmentCategory = 'rack' | 'bench' | 'freeweight' | 'machine' | 'cable' | 'bodyweight' | 'cardio';

export const CATEGORY_LABELS_KO: Record<EquipmentCategory, string> = {
  rack: '랙 · 프레임',
  bench: '벤치',
  freeweight: '프리웨이트',
  machine: '머신',
  cable: '케이블',
  bodyweight: '맨몸',
  cardio: '유산소',
};

export interface EquipmentMeasurement {
  /** 이 기구에서 실측해 두면 좋은 값 */
  field: 'barKg' | 'stepKg' | 'carriageKg' | 'maxDumbbellKg' | 'lightStepKg';
  label: string;
  default: number;
  /** 흔한 값들 — 온보딩에서 버튼으로 고르게 한다 */
  options: number[];
  hint?: string;
}

export interface EquipmentItem {
  id: string;
  name: string;
  category: EquipmentCategory;
  /** 대부분의 헬스장에 있는 기구 — 온보딩 기본 선택 */
  common?: boolean;
  measurement?: EquipmentMeasurement;
  /** 같은 기구에서 더 적어 둘 값 (덤벨의 가벼운 쪽 간격 등) */
  extraMeasurements?: readonly EquipmentMeasurement[];
  /** 이 기구가 정하는 중량 방식 (측정값이 들어가면 덮어쓴다) */
  loading?: LoadingSpec;
}

export const EQUIPMENT_CATALOG: readonly EquipmentItem[] = [
  {
    id: 'floor', name: '매트 · 맨몸 공간', category: 'bodyweight', common: true,
  },
  {
    id: 'barbell-set', name: '올림픽 바벨 + 플레이트', category: 'freeweight', common: true,
    measurement: {
      field: 'barKg', label: '빈 바 무게', default: 20, options: [20, 15, 10],
      hint: '올림픽 바는 20kg, 여성용은 15kg입니다',
    },
  },
  {
    id: 'ez-bar', name: 'EZ 바', category: 'freeweight', common: true,
    measurement: { field: 'barKg', label: '빈 바 무게', default: 10, options: [10, 7.5, 12] },
  },
  {
    id: 'dumbbells', name: '덤벨 세트', category: 'freeweight', common: true,
    measurement: {
      field: 'maxDumbbellKg', label: '가장 무거운 덤벨', default: 40, options: [10, 20, 30, 40, 50, 60],
    },
    extraMeasurements: [{
      field: 'lightStepKg', label: '가벼운 덤벨 간격', default: 1, options: [1, 2],
      hint: '10kg까지 1kg씩 있으면 1kg, 2·4·6kg처럼 있으면 2kg',
    }],
  },
  { id: 'power-rack', name: '파워랙 · 스쿼트랙', category: 'rack', common: true },
  { id: 'bench-flat', name: '플랫 벤치', category: 'bench', common: true },
  // 등받이를 세우는 벤치는 눕히면 평벤치다 — 플랫 벤치가 필요한 종목도 연다 (SUBSTITUTES)
  { id: 'bench-incline', name: '인클라인 · 조절식 벤치', category: 'bench', common: true },
  { id: 'pull-up-bar', name: '풀업 바', category: 'rack', common: true },
  { id: 'landmine', name: '랜드마인', category: 'rack' },
  { id: 'back-extension-bench', name: '백 익스텐션대', category: 'bench' },
  {
    id: 'cable-station', name: '케이블 스테이션', category: 'cable', common: true,
    measurement: {
      field: 'stepKg', label: '스택 간격', default: 5, options: [5, 2.5],
      hint: '핀을 한 칸 내릴 때 바뀌는 무게',
    },
  },
  {
    id: 'lat-pulldown-machine', name: '랫 풀다운', category: 'cable', common: true,
    measurement: { field: 'stepKg', label: '스택 간격', default: 5, options: [5, 2.5] },
  },
  {
    id: 'seated-row-machine', name: '시티드 로우', category: 'cable', common: true,
    measurement: { field: 'stepKg', label: '스택 간격', default: 5, options: [5, 2.5] },
  },
  { id: 'chest-press-machine', name: '체스트프레스 머신', category: 'machine', common: true },
  { id: 'shoulder-press-machine', name: '숄더프레스 머신', category: 'machine' },
  { id: 'pec-deck-machine', name: '펙덱 (플라이 머신)', category: 'machine', common: true },
  { id: 'chest-supported-row-machine', name: '체스트 서포티드 로우', category: 'machine' },
  {
    id: 'leg-press-machine', name: '레그프레스', category: 'machine', common: true,
    measurement: {
      field: 'carriageKg', label: '빈 캐리지 무게', default: 20, options: [0, 20, 30, 40],
      hint: '플레이트를 빼도 남는 무게. 모르면 20kg으로 두세요',
    },
  },
  {
    id: 'hack-squat-machine', name: '핵 스쿼트', category: 'machine',
    measurement: { field: 'carriageKg', label: '빈 캐리지 무게', default: 30, options: [20, 30, 40, 60] },
  },
  { id: 'leg-extension-machine', name: '레그 익스텐션', category: 'machine', common: true },
  { id: 'leg-curl-machine', name: '레그컬', category: 'machine', common: true },
  { id: 'calf-raise-machine', name: '카프레이즈 머신', category: 'machine', common: true },
  { id: 'seated-calf-machine', name: '시티드 카프레이즈', category: 'machine' },
  { id: 'dip-station', name: '딥스 바', category: 'rack', common: true },
  { id: 'preacher-bench', name: '프리처 벤치', category: 'bench', common: true },
  { id: 'ab-wheel', name: '앱 휠', category: 'bodyweight', common: true },
  { id: 't-bar-row-machine', name: 'T바 로우', category: 'machine' },
  { id: 'assisted-pull-up-machine', name: '어시스트 풀업 머신', category: 'machine' },
  { id: 'lateral-raise-machine', name: '레터럴 레이즈 머신', category: 'machine' },
  { id: 'hip-thrust-machine', name: '힙 쓰러스트 머신', category: 'machine' },
  // 실제 헬스장 목록에서 빠져 있던 것들
  { id: 'incline-chest-press-machine', name: '인클라인 체스트프레스 머신', category: 'machine' },
  { id: 'high-row-machine', name: '하이 로우 머신', category: 'machine' },
  { id: 'rear-delt-machine', name: '리어델트 머신 (벤트오버 레터럴)', category: 'machine' },
  {
    id: 'v-squat-machine', name: '브이 스쿼트 머신', category: 'machine',
    measurement: { field: 'carriageKg', label: '빈 캐리지 무게', default: 30, options: [20, 30, 40] },
  },
  { id: 'dip-machine', name: '트라이셉 딥스 머신', category: 'machine' },
  { id: 'preacher-curl-machine', name: '프리처 컬 머신', category: 'machine' },
  // 국내 헬스장에 흔한데 빠져 있던 것들 (4차)
  { id: 'kettlebells', name: '케틀벨', category: 'freeweight' },
  { id: 'trap-bar', name: '트랩바 (헥스바)', category: 'freeweight' },
  { id: 'bench-decline', name: '디클라인 벤치', category: 'bench' },
  { id: 'ab-bench', name: '복근 벤치 (싯업 벤치)', category: 'bench' },
  { id: 'ghd', name: 'GHD (글루트 햄 레이즈대)', category: 'bench' },
  { id: 'captains-chair', name: '니 레이즈대 (캡틴 체어)', category: 'rack' },
  { id: 'hip-abduction-machine', name: '힙 어브덕션 머신 (아웃타이)', category: 'machine' },
  { id: 'hip-adduction-machine', name: '힙 어덕션 머신 (이너타이)', category: 'machine' },
  { id: 'glute-kickback-machine', name: '글루트 킥백 머신', category: 'machine' },
  {
    id: 'pendulum-squat-machine', name: '펜듈럼 스쿼트 머신', category: 'machine',
    measurement: { field: 'carriageKg', label: '빈 캐리지 무게', default: 20, options: [0, 20, 30, 40] },
  },
  { id: 'belt-squat-machine', name: '벨트 스쿼트 머신', category: 'machine' },
  { id: 'ab-crunch-machine', name: '앱 크런치 머신', category: 'machine' },
  { id: 'torso-rotation-machine', name: '토르소 로테이션 머신', category: 'machine' },
  { id: 'triceps-extension-machine', name: '트라이셉 익스텐션 머신', category: 'machine' },
  // 종목을 열지 않지만 헬스장에 있는 것들. 목록을 다 적는 사람에게 빈칸이 남지 않게.
  { id: 'plyo-box', name: '스텝 박스 · 플라이오 박스', category: 'bodyweight' },
  { id: 'resistance-bands', name: '밴드 (고무 밴드)', category: 'bodyweight' },
  { id: 'medicine-ball', name: '메디신볼 · 슬램볼', category: 'freeweight' },
  { id: 'battle-rope', name: '배틀 로프', category: 'bodyweight' },
  // PT 스튜디오 · 회사 헬스장의 단골 — 철봉이나 천장에 매단 띠 두 가닥. 몸을 기울여 체중으로 한다
  { id: 'suspension-trainer', name: 'TRX (매달린 띠)', category: 'bodyweight' },
  /*
   * 폼롤러는 종목을 열지 않는다. 그래도 목록에 둔다 — 헬스장 기구를
   * 전부 적는 사람에게 "폼롤러는 어디 켜요?"가 남으면 목록이 틀린 것이다.
   */
  { id: 'foam-roller', name: '폼롤러', category: 'bodyweight' },
  /*
   * 유산소 기구도 종목을 열지 않는다. 몸 풀기를 어디서 시작할지 고르는 데 쓴다 —
   * 헬스장 한가운데서 제자리 걷기를 시키는 것보다 러닝머신 2분이 자연스럽다.
   */
  { id: 'treadmill', name: '러닝머신', category: 'cardio', common: true },
  // 이름은 하나만 — 유산소 목록 · 몸 풀기와 같은 '실내 자전거'. 다른 이름은 검색용 aka에
  { id: 'stationary-bike', name: '실내 자전거', category: 'cardio', common: true },
  { id: 'rowing-machine', name: '로잉머신', category: 'cardio' },
  { id: 'stair-climber', name: '천국의 계단 (스텝밀)', category: 'cardio' },
  /*
   * id는 'elliptical-machine' — 유산소 종목 id 'elliptical'(cardio.ts)과 겹치지 않게. 다른 유산소 기계도
   * 기구 id와 종목 id가 다르다 (treadmill / treadmill-walk, stationary-bike / bike).
   */
  { id: 'elliptical-machine', name: '일립티컬 · 크로스트레이너', category: 'cardio' },
  // 크로스핏 박스 · 요즘 헬스장의 바람개비 자전거 — 팔 손잡이도 같이 밀고 당겨 짧고 세게 타기 좋다(서킷 유산소)
  { id: 'air-bike-machine', name: '에어바이크', category: 'cardio' },
  {
    id: 'smith-machine', name: '스미스머신', category: 'rack', common: true,
    measurement: {
      field: 'barKg', label: '바 자체 무게', default: 15, options: [0, 7, 15, 20],
      hint: '기구마다 다릅니다. 카운터웨이트가 있으면 0에 가깝습니다',
    },
  },
];

const CATALOG_BY_ID = new Map(EQUIPMENT_CATALOG.map((item) => [item.id, item]));

export function equipmentItem(id: string): EquipmentItem | undefined {
  return CATALOG_BY_ID.get(id);
}

/**
 * 종목별로 필요한 기구. 전부 갖춰야 그 종목이 열린다.
 * 벤치프레스는 바벨만으로는 안 되고 벤치가 있어야 한다.
 */
export const EXERCISE_REQUIREMENTS: Record<string, readonly string[]> = {
  'barbell-bench-press': ['barbell-set', 'bench-flat'],
  'dumbbell-bench-press': ['dumbbells', 'bench-flat'],
  'incline-dumbbell-press': ['dumbbells', 'bench-incline'],
  'machine-chest-press': ['chest-press-machine'],
  'push-up': ['floor'],
  'inverted-row': ['power-rack'],
  'pike-push-up': ['floor'],
  'glute-bridge': ['floor'],
  'bodyweight-reverse-lunge': ['floor'],
  'reverse-crunch': ['floor'],
  'cable-fly': ['cable-station'],
  'pec-deck': ['pec-deck-machine'],

  'barbell-overhead-press': ['barbell-set'],
  'landmine-press': ['landmine'],
  'seated-dumbbell-press': ['dumbbells', 'bench-incline'],
  'machine-shoulder-press': ['shoulder-press-machine'],
  'lateral-raise': ['dumbbells'],
  'cable-lateral-raise': ['cable-station'],

  'pull-up': ['pull-up-bar'],
  'lat-pulldown': ['lat-pulldown-machine'],
  'neutral-grip-pulldown': ['lat-pulldown-machine'],
  'barbell-row': ['barbell-set'],
  'chest-supported-row': ['chest-supported-row-machine'],
  'seated-cable-row': ['seated-row-machine'],
  'face-pull': ['cable-station'],
  'reverse-pec-deck': ['pec-deck-machine'],

  'back-squat': ['barbell-set', 'power-rack'],
  'hack-squat': ['hack-squat-machine'],
  'leg-press': ['leg-press-machine'],
  'goblet-squat': ['dumbbells'],
  'walking-lunge': ['dumbbells'],
  'leg-extension': ['leg-extension-machine'],

  'conventional-deadlift': ['barbell-set'],
  'romanian-deadlift': ['barbell-set'],
  'hip-thrust': ['barbell-set', 'bench-flat'],
  'lying-leg-curl': ['leg-curl-machine'],
  'back-extension': ['back-extension-bench'],

  'barbell-curl': ['ez-bar'],
  'incline-dumbbell-curl': ['dumbbells', 'bench-incline'],
  'hammer-curl': ['dumbbells'],
  'triceps-pushdown': ['cable-station'],
  'overhead-cable-extension': ['cable-station'],

  'standing-calf-raise': ['calf-raise-machine'],
  'hanging-leg-raise': ['pull-up-bar'],
  'cable-crunch': ['cable-station'],
  'plank': ['floor'],

  // 확장 (2차)
  'incline-barbell-press': ['barbell-set', 'bench-incline'],
  // 발을 거는 디클라인 벤치가 있어야 한다. 플랫 벤치로는 디클라인이 안 된다.
  'decline-barbell-press': ['barbell-set', 'bench-decline'],
  'chest-dip': ['dip-station'],
  'smith-bench-press': ['smith-machine', 'bench-flat'],
  'low-to-high-cable-fly': ['cable-station'],
  'floor-press': ['barbell-set', 'floor'],

  'chin-up': ['pull-up-bar'],
  'one-arm-dumbbell-row': ['dumbbells', 'bench-flat'],
  't-bar-row': ['t-bar-row-machine'],
  'pendlay-row': ['barbell-set'],
  'straight-arm-pulldown': ['cable-station'],
  'assisted-pull-up': ['assisted-pull-up-machine'],

  'arnold-press': ['dumbbells', 'bench-incline'],
  'machine-lateral-raise': ['lateral-raise-machine'],
  'front-raise': ['dumbbells'],
  'cable-rear-delt-fly': ['cable-station'],
  'barbell-shrug': ['barbell-set'],
  'dumbbell-shrug': ['dumbbells'],

  'preacher-curl': ['preacher-bench', 'ez-bar'],
  'cable-curl': ['cable-station'],
  'concentration-curl': ['dumbbells'],

  'close-grip-bench-press': ['barbell-set', 'bench-flat'],
  'skull-crusher': ['ez-bar', 'bench-flat'],
  'triceps-dip': ['dip-station'],
  'triceps-kickback': ['dumbbells'],

  'front-squat': ['barbell-set', 'power-rack'],
  'bulgarian-split-squat': ['dumbbells', 'bench-flat'],
  'step-up': ['dumbbells', 'bench-flat'],
  'smith-squat': ['smith-machine'],

  'sumo-deadlift': ['barbell-set'],
  'stiff-leg-deadlift': ['barbell-set'],
  'good-morning': ['barbell-set', 'power-rack'],
  'cable-pull-through': ['cable-station'],
  'seated-leg-curl': ['leg-curl-machine'],
  'machine-hip-thrust': ['hip-thrust-machine'],

  'seated-calf-raise': ['seated-calf-machine'],
  'leg-press-calf-raise': ['leg-press-machine'],
  'ab-wheel-rollout': ['ab-wheel'],
  'side-plank': ['floor'],
  'dead-bug': ['floor'],
  'wrist-curl': ['dumbbells'],
  'farmers-walk': ['dumbbells'],

  // 3차
  'machine-incline-chest-press': ['incline-chest-press-machine'],
  'machine-high-row': ['high-row-machine'],
  'machine-rear-delt-raise': ['rear-delt-machine'],
  'v-squat': ['v-squat-machine'],
  'machine-triceps-dip': ['dip-machine'],
  'machine-preacher-curl': ['preacher-curl-machine'],

  // 4차
  'kettlebell-swing': ['kettlebells'],
  'decline-sit-up': ['ab-bench'],
  'machine-hip-abduction': ['hip-abduction-machine'],
  'machine-hip-adduction': ['hip-adduction-machine'],
  'machine-glute-kickback': ['glute-kickback-machine'],
  'pendulum-squat': ['pendulum-squat-machine'],
  'belt-squat': ['belt-squat-machine'],
  'trap-bar-deadlift': ['trap-bar'],
  'glute-ham-raise': ['ghd'],
  'machine-crunch': ['ab-crunch-machine'],
  'torso-rotation': ['torso-rotation-machine'],
  'machine-triceps-extension': ['triceps-extension-machine'],
  'captains-chair-knee-raise': ['captains-chair'],
  // 덤벨만 있으면 되는 것 — 홈짐에서도 등 · 뒤허벅지 · 종아리 · 후면 어깨가 빠지지 않게
  'dumbbell-romanian-deadlift': ['dumbbells'],
  'dumbbell-bent-over-row': ['dumbbells'],
  'dumbbell-calf-raise': ['dumbbells'],
  'dumbbell-rear-delt-fly': ['dumbbells'],
  'dumbbell-floor-press': ['dumbbells', 'floor'],
  'standing-dumbbell-press': ['dumbbells'],
  'dumbbell-overhead-extension': ['dumbbells'],
  // 5차
  'dumbbell-curl': ['dumbbells'],
  // 벤치 끝이나 튼튼한 식탁 — 바닥 공간만 있으면 된다
  'incline-push-up': ['floor'],
  'bodyweight-squat': ['floor'],
  'single-leg-calf-raise': ['floor'],
  'band-row': ['resistance-bands'],
  'band-pull-apart': ['resistance-bands'],
  'band-lateral-raise': ['resistance-bands'],
  'dumbbell-hip-thrust': ['dumbbells', 'bench-flat'],
  'dumbbell-reverse-lunge': ['dumbbells'],
  'dumbbell-sumo-squat': ['dumbbells'],
  'cable-glute-kickback': ['cable-station'],
  'dumbbell-fly': ['dumbbells', 'bench-flat'],
  'smith-incline-press': ['smith-machine', 'bench-incline'],
  'smith-shoulder-press': ['smith-machine', 'bench-incline'],
  'crunch': ['floor'],
  // 매트 하나로 하는 초보 종목
  'knee-push-up': ['floor'],
  'bird-dog': ['floor'],
  'superman': ['floor'],
  // 맨몸 숨찬 동작 — 마무리 운동에만
  'mountain-climber': ['floor'],
  'jumping-jack': ['floor'],
  'step-back-burpee': ['floor'],
  'squat-jump': ['floor'],
  'bear-crawl': ['floor'],
  // 6차
  'trx-row': ['suspension-trainer'],
  'trx-chest-press': ['suspension-trainer'],
  'smith-hip-thrust': ['smith-machine', 'bench-flat'],
  'smith-split-squat': ['smith-machine'],
  'dumbbell-pullover': ['dumbbells', 'bench-flat'],
  // 7차
  'dumbbell-push-press': ['dumbbells'],
  'kettlebell-deadlift': ['kettlebells'],
  // 어시스트 머신은 대개 풀업 · 딥스 겸용 — 무릎 패드가 몸을 들어 주는 같은 기계다
  'assisted-dip': ['assisted-pull-up-machine'],
};

/**
 * 대신 쓸 수 있는 기구. 요구 기구 목록(EXERCISE_REQUIREMENTS)은 대표 기구 하나씩만 적고,
 * 같은 일을 하는 다른 기구는 여기서 받아 준다. '*'는 모든 종목에 해당한다.
 *   - 조절식(인클라인) 벤치는 눕히면 평벤치다. 거꾸로는 안 된다 — 평벤치는 세울 수 없다.
 *   - 크로스핏 박스엔 EZ바가 없어도 바벨로 컬을 한다. 케이블 기둥에서도 앉아서 로우를 한다.
 */
export const SUBSTITUTES: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  '*': { 'bench-flat': ['bench-incline'] },
  'barbell-curl': { 'ez-bar': ['barbell-set'] },
  'inverted-row': { 'power-rack': ['smith-machine'] },
  'seated-cable-row': { 'seated-row-machine': ['cable-station'] },
  'goblet-squat': { dumbbells: ['kettlebells'] },
  'step-up': { 'bench-flat': ['plyo-box'] },
  /*
   * 국내 헬스장의 T바 로우는 대부분 랜드마인(바벨 한쪽 끝을 꽂는 받침)에 바벨을 꽂고 V 손잡이를 걸어서 한다.
   * 전용 T바 기계가 없어도 랜드마인이 있으면 같은 종목이다. 시연도 바닥 축에 꽂힌 봉으로 그린다.
   */
  't-bar-row': { 't-bar-row-machine': ['landmine'] },
};

function substitutesFor(needId: string, exerciseId?: string): readonly string[] {
  const own = exerciseId ? SUBSTITUTES[exerciseId]?.[needId] ?? [] : [];
  return [...own, ...(SUBSTITUTES['*']?.[needId] ?? [])];
}

/** 필요한 기구(needId)를 가졌는가 — 대신 쓸 수 있는 기구도 받아 준다. */
export function hasEquipment(needId: string, selected: ReadonlySet<string>, exerciseId?: string): boolean {
  return selected.has(needId) || substitutesFor(needId, exerciseId).some((id) => selected.has(id));
}

export function requirementsMet(exerciseId: string, selected: ReadonlySet<string>): boolean {
  const required = EXERCISE_REQUIREMENTS[exerciseId];
  if (!required) return true; // 요구사항을 모르는 종목은 막지 않는다
  return required.every((id) => hasEquipment(id, selected, exerciseId));
}

/** 이 종목에 아직 없는 기구 (화면에 보일 대표 기구 id). 다 있으면 빈 목록. */
export function missingRequirements(exerciseId: string, selectedIds: readonly string[]): string[] {
  const selected = new Set(selectedIds);
  return (EXERCISE_REQUIREMENTS[exerciseId] ?? []).filter((id) => !hasEquipment(id, selected, exerciseId));
}

/**
 * 고른 기구 중 지금 이 종목을 열어 주는 것. 대표 기구가 있으면 그것, 없으면 대신 쓰는 기구.
 * "이 기구 없어요"를 누르면 이 기구들을 끈다 — 평벤치 대신 조절식 벤치로 열린 종목이면 조절식 벤치를.
 */
export function satisfyingEquipment(exerciseId: string, selectedIds: readonly string[]): string[] {
  const selected = new Set(selectedIds);
  const out: string[] = [];
  for (const need of EXERCISE_REQUIREMENTS[exerciseId] ?? []) {
    const found = selected.has(need) ? need : substitutesFor(need, exerciseId).find((id) => selected.has(id));
    if (found && !out.includes(found)) out.push(found);
  }
  return out;
}

/** 이 기구로 할 수 있는 종목 id — 대신 쓰는 기구로 쓰이는 종목도 센다. */
export function exercisesUsing(equipmentId: string): string[] {
  return Object.entries(EXERCISE_REQUIREMENTS)
    .filter(([exerciseId, needs]) => needs.some((need) => need === equipmentId || substitutesFor(need, exerciseId).includes(equipmentId)))
    .map(([exerciseId]) => exerciseId);
}

/** 선택한 기구로 할 수 있는 종목. */
export function availableExercises(
  selectedIds: readonly string[],
  pool: readonly Exercise[] = EXERCISES,
): Exercise[] {
  const selected = new Set(selectedIds);
  return pool.filter((exercise) => requirementsMet(exercise.id, selected));
}

/** 이 기구를 추가하면 새로 열리는 종목. 온보딩에서 "+3 종목"을 보여주는 데 쓴다. */
export function wouldEnable(
  itemId: string,
  selectedIds: readonly string[],
  pool: readonly Exercise[] = EXERCISES,
): Exercise[] {
  if (selectedIds.includes(itemId)) return [];
  const before = new Set(availableExercises(selectedIds, pool).map((e) => e.id));
  return availableExercises([...selectedIds, itemId], pool).filter((e) => !before.has(e.id));
}

/** 기구 목록을 "열리는 종목이 많은 순"으로 정렬해 추천한다. */
export function suggestNextEquipment(
  selectedIds: readonly string[],
  pool: readonly Exercise[] = EXERCISES,
): { item: EquipmentItem; unlocks: Exercise[] }[] {
  return EQUIPMENT_CATALOG
    .filter((item) => !selectedIds.includes(item.id))
    .map((item) => ({ item, unlocks: wouldEnable(item.id, selectedIds, pool) }))
    .filter((entry) => entry.unlocks.length > 0)
    .sort((a, b) => b.unlocks.length - a.unlocks.length);
}

export interface MuscleCoverage {
  muscle: MuscleGroup;
  label: string;
  /** 그 부위를 주동근으로 쓰는 가능 종목 수 */
  directOptions: number;
  /** 운동 DB 전체에 존재하는 직접 종목 수 — 기구를 다 갖춰도 이 수를 넘지 못한다 */
  possibleOptions: number;
  /** 종목이 충분한가 */
  sufficient: boolean;
  /** 부족할 때 추가하면 좋은 기구 */
  suggestion?: EquipmentItem;
}

/** 선택한 기구로 모든 부위를 훈련할 수 있는지 점검한다. */
export function coverageReport(
  selectedIds: readonly string[],
  pool: readonly Exercise[] = EXERCISES,
): MuscleCoverage[] {
  const available = availableExercises(selectedIds, pool);

  return MUSCLE_GROUPS.map((muscle) => {
    const directOptions = available.filter((e) => (e.contribution[muscle] ?? 0) >= 0.85).length;
    const possibleOptions = pool.filter((e) => (e.contribution[muscle] ?? 0) >= 0.85).length;

    // 기구를 다 갖춰도 직접 종목이 없는 부위는 사용자가 해결할 수 없다.
    // 간접 볼륨으로 충분한 부위(전면 삼각근·전완)도 구멍으로 보지 않는다.
    const reachable = Math.min(2, possibleOptions);
    const sufficient =
      directOptions >= reachable || muscle === 'frontDelt' || muscle === 'forearms';

    let suggestion: EquipmentItem | undefined;
    if (!sufficient) {
      const best = suggestNextEquipment(selectedIds, pool)
        .filter((entry) => entry.unlocks.some((e) => (e.contribution[muscle] ?? 0) >= 0.85))[0];
      suggestion = best?.item;
    }

    return { muscle, label: MUSCLE_LABELS_KO[muscle], directOptions, possibleOptions, sufficient, suggestion };
  });
}

/* ── 선택을 GymProfile 로 ─────────────────────────────────── */

export type MeasurementValues = Record<string, Partial<Record<EquipmentMeasurement['field'], number>>>;

export interface GymSelection {
  id?: string;
  name?: string;
  equipmentIds: readonly string[];
  /** 기구별 실측값. { 'barbell-set': { barKg: 15 } } */
  measurements?: MeasurementValues;
  /** 보유 플레이트 (한쪽 기준 종류) */
  plates?: number[];
}

/**
 * 덤벨 최대 무게에 맞춰 보유 덤벨 목록을 만든다.
 * 10kg까지는 가벼운 덤벨 간격(보통 1kg)씩 — 2kg 다음이 4kg이면 처음 하는 사람에겐 두 배다.
 * 그 위로 40kg까지 2kg씩, 그 위는 5kg씩.
 */
export function dumbbellLadder(maxKg: number, lightStepKg = 1): number[] {
  const step = lightStepKg > 0 ? lightStepKg : 1;
  const values: number[] = [];
  for (let kg = step; kg <= Math.min(maxKg, 10) + 1e-9; kg += step) values.push(Math.round(kg * 10) / 10);
  for (let kg = 12; kg <= Math.min(maxKg, 40); kg += 2) values.push(kg);
  for (let kg = 45; kg <= maxKg; kg += 5) values.push(kg);
  return values;
}

/** 케틀벨은 4 · 6 · 8kg 다음부터 4kg씩 뛴다. */
export const KETTLEBELL_LADDER: readonly number[] = [4, 6, 8, 12, 16, 20, 24, 28, 32];

/**
 * 온보딩에서 고른 기구와 실측값을 엔진이 쓰는 GymProfile 로 바꾼다.
 * 선택하지 않은 기구가 필요한 종목은 전부 'unavailable' 로 막힌다.
 */
export function gymFromCatalog(selection: GymSelection): GymProfile {
  const selected = new Set(selection.equipmentIds);
  const measured = selection.measurements ?? {};
  const value = (itemId: string, field: EquipmentMeasurement['field']) => {
    const item = equipmentItem(itemId);
    const spec = [item?.measurement, ...(item?.extraMeasurements ?? [])].find((m) => m?.field === field);
    return measured[itemId]?.[field] ?? spec?.default;
  };

  const plates = selection.plates ?? DEFAULT_GYM.defaults.barbell.plates;
  const barKg = value('barbell-set', 'barKg') ?? 20;
  const stackStep = value('cable-station', 'stepKg') ?? 5;
  const maxDumbbell = value('dumbbells', 'maxDumbbellKg') ?? 40;
  const lightStep = value('dumbbells', 'lightStepKg') ?? 1;

  const overrides: GymProfile['overrides'] = {};

  // 없는 기구가 필요한 종목을 막는다.
  for (const exercise of EXERCISES) {
    if (!requirementsMet(exercise.id, selected)) overrides[exercise.id] = 'unavailable';
  }

  // 실측값이 있는 기구는 종목별 명세를 따로 준다.
  if (selected.has('ez-bar')) {
    // EZ바로 하는 종목은 전부 EZ바 무게(보통 10kg)부터 — 스컬 크러셔 · 프리처 컬이 20kg 올림픽 바로 시작하던 것
    const ez = {
      kind: 'barbell' as const,
      barKg: value('ez-bar', 'barKg') ?? 10,
      plates: plates.filter((plate) => plate <= 10),
    };
    for (const [id, needs] of Object.entries(EXERCISE_REQUIREMENTS)) {
      if (needs.includes('ez-bar') && overrides[id] !== 'unavailable') overrides[id] = { ...ez };
    }
  }
  if (selected.has('leg-press-machine')) {
    overrides['leg-press'] = {
      kind: 'plateLoaded',
      carriageKg: value('leg-press-machine', 'carriageKg') ?? 20,
      plates,
      sides: 2,
    };
  }
  if (selected.has('smith-machine')) {
    const smithBar = value('smith-machine', 'barKg') ?? 15;
    // 스미스로 하는 종목 전부 — 목록을 따로 적어 두면 새 스미스 종목(힙 쓰러스트 · 스플릿 스쿼트)이 20kg 바로 계산된다
    for (const [exerciseId, needs] of Object.entries(EXERCISE_REQUIREMENTS)) {
      if (needs.includes('smith-machine') && overrides[exerciseId] !== 'unavailable') {
        overrides[exerciseId] = { kind: 'barbell', barKg: smithBar, plates };
      }
    }
  }
  if (selected.has('pendulum-squat-machine')) {
    overrides['pendulum-squat'] = {
      kind: 'plateLoaded',
      carriageKg: value('pendulum-squat-machine', 'carriageKg') ?? 20,
      plates,
      sides: 2,
    };
  }
  if (selected.has('kettlebells')) {
    // 케틀벨은 4kg씩 뛴다. 덤벨 사다리로 계산하면 없는 무게가 처방된다.
    overrides['kettlebell-swing'] = { kind: 'dumbbell', availableKg: [...KETTLEBELL_LADDER] };
    overrides['kettlebell-deadlift'] = { kind: 'dumbbell', availableKg: [...KETTLEBELL_LADDER] };
    // 덤벨 없이 케틀벨로 하는 고블릿 스쿼트도 케틀벨 무게로
    if (!selected.has('dumbbells') && overrides['goblet-squat'] !== 'unavailable') {
      overrides['goblet-squat'] = { kind: 'dumbbell', availableKg: [...KETTLEBELL_LADDER] };
    }
  }
  if (selected.has('trap-bar')) {
    overrides['trap-bar-deadlift'] = { kind: 'barbell', barKg: 25, plates };
  }
  // 브이 스쿼트도 원판을 끼우는 기계다. 빈 캐리지 무게가 기계마다 다르다.
  if (selected.has('v-squat-machine')) {
    overrides['v-squat'] = {
      kind: 'plateLoaded',
      carriageKg: value('v-squat-machine', 'carriageKg') ?? 30,
      plates,
      sides: 2,
    };
  }
  if (selected.has('hack-squat-machine')) {
    overrides['hack-squat'] = {
      kind: 'plateLoaded',
      carriageKg: value('hack-squat-machine', 'carriageKg') ?? 30,
      plates,
      sides: 2,
    };
  }
  for (const [itemId, exerciseIds] of [
    ['lat-pulldown-machine', ['lat-pulldown', 'neutral-grip-pulldown']],
    ['seated-row-machine', ['seated-cable-row']],
  ] as const) {
    if (!selected.has(itemId)) continue;
    const step = value(itemId, 'stepKg') ?? 5;
    for (const exerciseId of exerciseIds) {
      overrides[exerciseId] = {
        kind: 'stack', minKg: step, stepKg: step, maxKg: 120, addOnKg: [2.5],
      };
    }
  }

  return {
    id: selection.id ?? 'my-gym',
    name: selection.name ?? '내 헬스장',
    defaults: {
      barbell: { kind: 'barbell', barKg, plates },
      dumbbell: { kind: 'dumbbell', availableKg: dumbbellLadder(maxDumbbell, lightStep) },
      stack: { kind: 'stack', minKg: stackStep, stepKg: stackStep, maxKg: 100, addOnKg: [2.5] },
      plateLoaded: { kind: 'plateLoaded', carriageKg: 25, plates, sides: 2 },
      bodyweight: { kind: 'bodyweight', addedKg: [2.5, 5, 10, 15, 20] },
    },
    overrides,
  };
}

/** 대부분의 헬스장에 있는 기구로 시작하는 기본 선택. */
export const COMMON_EQUIPMENT_IDS: readonly string[] = EQUIPMENT_CATALOG
  .filter((item) => item.common)
  .map((item) => item.id);

/* ── 이름을 몰라도 알아보게 ─────────────────────────────── */

export interface EquipmentGuide {
  /** 다르게 부르는 이름들. 검색에 쓴다 */
  aka: string[];
  /** 생김새 한 줄 — 이름을 몰라도 헬스장에서 찾을 수 있어야 한다 */
  look: string;
}

/**
 * 기구 설명.
 *
 * "올림픽 바벨 + 플레이트"나 "펙덱"이 뭔지 모르는 사람이 훨씬 많다. 이름만
 * 늘어놓고 고르라고 하면 초보자는 거기서 앱을 닫는다. 그래서 다르게 부르는
 * 이름과 생김새를 같이 준다 — "긴 봉에 원판 끼우는 것"이라고 하면 안다.
 */
export const EQUIPMENT_GUIDE: Record<string, EquipmentGuide> = {
  floor: {
    aka: ['매트', '맨몸', '스트레칭 존', '요가매트'],
    look: '바닥에 깔린 매트입니다. 팔굽혀펴기나 플랭크를 할 수 있는 빈 공간입니다',
  },
  'barbell-set': {
    aka: ['긴 바벨', '봉', '원판', '바벨', '역기', '데드리프트 플랫폼'],
    look: '2m쯤 되는 긴 쇠봉과 양쪽에 끼우는 둥근 원판입니다',
  },
  'ez-bar': {
    aka: ['굽은 바', 'W바', '지그재그 봉', '컬바', '이지바', 'EZ바'],
    look: '가운데가 W자로 굽은 짧은 봉입니다. 팔 운동에 씁니다',
  },
  dumbbells: {
    aka: ['아령', '덤벨'],
    look: '한 손으로 드는 아령입니다. 보통 벽 쪽 거치대에 무게순으로 놓여 있습니다',
  },
  'power-rack': {
    aka: ['랙', '스쿼트랙', '철장', '파워케이지', '파워랙', '스쿼트 랙', '하프랙'],
    look: '사람이 들어가는 네모난 철제 구조물입니다. 안에서 바벨을 들어올립니다',
  },
  'bench-flat': {
    aka: ['벤치', '평평한 벤치', '눕는 의자', '벤치프레스대', '벤치 프레스 랙', '플랫벤치'],
    look: '평평하게 누울 수 있는 긴 의자입니다',
  },
  'bench-incline': {
    aka: ['기울어진 벤치', '경사 벤치', '인클라인', '인클라인 벤치', '인클라인 벤치프레스대', '조절 벤치', '어저스터블 벤치', '조절식 벤치', 'FID 벤치', '각도 조절 벤치'],
    look: '등받이 각도를 세울 수 있는 벤치입니다. 눕히면 평벤치로도 씁니다',
  },
  'pull-up-bar': {
    aka: ['철봉', '턱걸이 봉', '풀업'],
    look: '천장이나 기둥에 달린 가로 봉입니다. 매달려서 턱걸이를 합니다',
  },
  landmine: {
    aka: ['한쪽 고정 바벨', '랜드마인'],
    look: '바벨 한쪽 끝이 바닥에 고정돼 비스듬히 움직이는 장치입니다',
  },
  'back-extension-bench': {
    aka: ['허리 운동대', '로만체어', '백익스텐션', '로만체어', '45도 백익스텐션', '백익스텐션'],
    look: '허벅지를 받치고 상체를 숙였다 펴는 비스듬한 받침대입니다',
  },
  'cable-station': {
    aka: ['케이블', '줄 당기는 기계', '도르래', '크로스오버', '케이블 크로스오버', '크로스오버 케이블', '펑셔널 트레이너'],
    look: '기둥에 줄(케이블)이 달려 있고 손잡이를 갈아 끼우는 기계입니다. 추가 핀으로 조절됩니다',
  },
  'lat-pulldown-machine': {
    aka: ['랫풀', '위에서 당기는 기계', '풀다운', '프론트 풀다운', '와이드 풀다운', '풀다운 머신', '랫풀다운 머신'],
    look: '앉아서 머리 위의 긴 봉을 아래로 당기는 기계입니다',
  },
  'seated-row-machine': {
    aka: ['로우 머신', '앉아서 당기는 기계', '시티드로우', '로우 케이블', '케이블 로우'],
    look: '앉아서 손잡이를 몸 쪽으로 당기는 기계입니다',
  },
  'chest-press-machine': {
    aka: ['체스트프레스', '가슴 미는 기계', '와이드 체스트 프레스', '디클라인 체스트 프레스', '체스트 프레스'],
    look: '앉아서 앞으로 미는 기계입니다. 가슴 운동입니다',
  },
  'shoulder-press-machine': {
    aka: ['숄더프레스', '어깨 미는 기계', '숄더 프레스', '어깨 프레스 머신'],
    look: '앉아서 위로 미는 기계입니다. 어깨 운동입니다',
  },
  'pec-deck-machine': {
    aka: ['펙덱', '플라이 머신', '나비 기계', '버터플라이', '체스트 플라이 머신', '펙플라이'],
    look: '앉아서 양팔을 안으로 모으는 기계입니다. 나비처럼 생겼습니다',
  },
  'chest-supported-row-machine': {
    aka: ['가슴 대고 당기는 기계', '시티드 로우 머신', '레버 로우', '아이소 로우', '레버 로우 머신', '아이소 래터럴 로우', '로우 로우', '로우로우 머신'],
    look: '가슴을 받침대에 대고 엎드려 당기는 기계입니다',
  },
  'leg-press-machine': {
    aka: ['레그프레스', '다리 미는 기계', '45도 레그프레스', '수평 레그프레스', '레그 프레스 머신'],
    look: '앉거나 누워서 발판을 다리로 밀어내는 큰 기계입니다',
  },
  'hack-squat-machine': {
    aka: ['핵스쿼트', '어깨로 미는 스쿼트 기계', '핵 스쿼트 머신'],
    look: '비스듬히 누워 어깨로 받치고 밀어 올리는 기계입니다',
  },
  'leg-extension-machine': {
    aka: ['레그익스텐션', '앉아서 다리 펴는 기계', '레그 익스텐션 머신'],
    look: '앉아서 발목 앞의 롤러를 걸고 무릎을 펴는 기계입니다',
  },
  'leg-curl-machine': {
    aka: ['레그컬', '다리 접는 기계', '햄스트링 기계', '라잉 레그컬', '시티드 레그컬', '레그컬 머신', '스탠딩 레그컬', '레그 컬'],
    look: '엎드리거나 앉아서 발목 뒤의 롤러를 걸고 무릎을 접는 기계입니다',
  },
  'calf-raise-machine': {
    aka: ['종아리 기계', '카프레이즈', '카프레이즈 머신', '스탠딩 카프레이즈'],
    look: '서서 어깨로 받치고 뒤꿈치를 드는 기계입니다',
  },
  'seated-calf-machine': {
    aka: ['앉아서 하는 종아리 기계'],
    look: '앉아서 무릎 위에 패드를 얹고 뒤꿈치를 드는 기계입니다',
  },
  'dip-station': {
    aka: ['딥스', '평행봉'],
    look: '어깨너비 평행봉 두 개입니다. 몸을 띄워 내렸다 올립니다',
  },
  'preacher-bench': {
    aka: ['프리처', '팔 받침대', '암컬 벤치', '프리처 컬 벤치', '프리처 벤치'],
    look: '팔을 비스듬한 패드에 얹고 컬을 하는 의자입니다',
  },
  'ab-wheel': {
    aka: ['앱휠', '복근 롤러', '바퀴'],
    look: '양쪽에 손잡이가 달린 작은 바퀴입니다',
  },
  't-bar-row-machine': {
    aka: ['티바로우', 'T바', 'T바 머신', 'T바 로우 머신'],
    look: '한쪽이 바닥에 고정된 바에 원판을 끼우고 당기는 기구입니다',
  },
  'assisted-pull-up-machine': {
    aka: ['어시스트 풀업', '보조 턱걸이 기계', '그래비트론', '어시스트 머신', '어시스트 딥스', '어시스트 풀업 딥스', '어시스트 딥스 풀업', '친딥 어시스트'],
    look: '무릎이나 발을 얹는 발판이 올라와 턱걸이를 도와주는 기계입니다',
  },
  'lateral-raise-machine': {
    aka: ['레터럴레이즈 머신', '옆으로 드는 기계', '사이드 레터럴 머신', '사레레 머신', '사이드 레이즈 머신'],
    look: '앉아서 팔꿈치로 패드를 밀어 옆으로 올리는 기계입니다',
  },
  'hip-thrust-machine': {
    aka: ['힙쓰러스트 기계', '엉덩이 기계'],
    look: '앉아서 골반 위에 패드를 얹고 밀어 올리는 기계입니다',
  },
  'incline-chest-press-machine': {
    aka: ['인클라인 체스트프레스', '인클라인 체스트 프레스 머신', '윗가슴 미는 기계'],
    look: '앉아서 비스듬히 위쪽 앞으로 미는 기계입니다. 윗가슴 운동입니다',
  },
  'high-row-machine': {
    aka: ['하이로우', '하이 로우', '하이 로우 머신'],
    look: '앉아서 머리 위쪽 손잡이를 비스듬히 아래로 당기는 기계입니다. 원판을 끼우는 것이 많습니다',
  },
  'rear-delt-machine': {
    aka: ['벤트오버 레터럴 레이즈 머신', '벤트오버 레터럴', '리어델트 머신', '후면 어깨 기계'],
    look: '가슴을 패드에 대고 엎드려 팔을 옆 뒤로 벌리는 기계입니다',
  },
  'v-squat-machine': {
    aka: ['브이스쿼트', 'V스쿼트', 'V 스쿼트'],
    look: '어깨 패드를 메고 비스듬한 레일을 따라 앉았다 일어나는 기계입니다. 원판을 끼웁니다',
  },
  'dip-machine': {
    aka: ['트라이셉 딥스 머신', '딥스 머신', '시티드 딥스'],
    look: '앉아서 양옆 손잡이를 아래로 밀어 내리는 기계입니다. 삼두 운동입니다',
  },
  'preacher-curl-machine': {
    aka: ['프리처 컬 머신', '머신 프리처', '바이셉 컬 머신', '암컬 머신', '이두 머신'],
    look: '팔을 패드에 얹고 손잡이를 당겨 올리는 기계입니다',
  },
  kettlebells: {
    aka: ['케틀벨', '캐틀벨', '손잡이 달린 쇠공'],
    look: '쇠공 위에 손잡이가 달린 기구입니다',
  },
  'trap-bar': {
    aka: ['트랩바', '헥스바', '육각 바'],
    look: '육각형 테 안에 들어가 서서 드는 바입니다',
  },
  'bench-decline': {
    aka: ['디클라인 벤치', '발 거는 벤치'],
    look: '머리 쪽이 낮게 기울고 다리를 거는 패드가 있는 벤치입니다',
  },
  'ab-bench': {
    aka: ['복근 벤치', '싯업 벤치', '싯업보드', '윗몸일으키기 벤치'],
    look: '발을 거는 롤러가 달린 기울어진 좁은 벤치입니다',
  },
  ghd: {
    aka: ['GHD', '글루트햄', '글루트 햄 레이즈'],
    look: '허벅지를 받치고 발목을 거는, 길게 누운 받침대입니다',
  },
  'captains-chair': {
    aka: ['캡틴 체어', '니레이즈', '레그레이즈 기구', '레그 레이즈대'],
    look: '등을 기대고 팔꿈치로 버티며 다리를 드는 높은 의자 모양 기구입니다',
  },
  'hip-abduction-machine': {
    aka: ['힙 어브덕션', '어브덕션', '아웃타이', '아웃 싸이', '아우터 싸이'],
    look: '앉아서 무릎 바깥쪽 패드를 밖으로 벌리는 기계입니다',
  },
  'hip-adduction-machine': {
    aka: ['힙 어덕션', '어덕션', '이너타이', '이너 싸이'],
    look: '앉아서 무릎 안쪽 패드를 안으로 모으는 기계입니다',
  },
  'glute-kickback-machine': {
    aka: ['글루트 킥백', '힙 킥백', '킥백 머신', '힙 익스텐션 머신', '멀티힙', '멀티 힙'],
    look: '엎드리거나 서서 한 다리로 발판을 뒤로 차는 기계입니다',
  },
  'pendulum-squat-machine': {
    aka: ['펜듈럼', '펜듈럼 스쿼트'],
    look: '어깨 패드가 진자처럼 호를 그리며 내려가는 스쿼트 기계입니다',
  },
  'belt-squat-machine': {
    aka: ['벨트 스쿼트', '벨트스쿼트'],
    look: '허리 벨트에 무게를 걸고 발판 위에서 앉았다 일어나는 기계입니다',
  },
  'ab-crunch-machine': {
    aka: ['앱 크런치', '복근 머신', '크런치 머신'],
    look: '앉아서 가슴 앞 패드를 안고 몸을 앞으로 마는 기계입니다',
  },
  'torso-rotation-machine': {
    aka: ['토르소', '로터리 토르소', '허리 돌리는 기계', '트위스트 머신'],
    look: '앉아서 상체를 좌우로 돌리는 기계입니다',
  },
  'triceps-extension-machine': {
    aka: ['트라이셉 익스텐션 머신', '삼두 머신', '트라이셉스 머신'],
    look: '팔꿈치를 패드에 대고 손잡이를 아래로 펴는 기계입니다',
  },
  'plyo-box': {
    aka: ['스텝박스', '스텝 박스', '플라이오 박스', '점프 박스'],
    look: '올라서거나 뛰어오르는 단단한 상자입니다',
  },
  'resistance-bands': {
    aka: ['밴드', '고무밴드', '루프밴드', '파워밴드', '튜빙'],
    look: '당기면 늘어나는 고무줄입니다. 고리 모양도, 손잡이가 달린 것도 있습니다',
  },
  'medicine-ball': {
    aka: ['메디신볼', '슬램볼', '월볼'],
    look: '손으로 들고 던지거나 바닥에 내려치는, 무게가 든 공입니다',
  },
  'battle-rope': {
    aka: ['배틀로프', '배틀 로프', '굵은 밧줄'],
    look: '바닥에 고정된 굵은 밧줄입니다. 양손으로 흔듭니다',
  },
  'suspension-trainer': {
    aka: ['TRX', '티알엑스', '서스펜션', '서스펜션 트레이너', '서스펜션 스트랩', '매달린 줄', '스트랩'],
    look: '철봉이나 천장에 매단 띠 두 가닥 끝에 손잡이가 달려 있습니다. 몸을 기울여 체중으로 운동합니다',
  },
  'foam-roller': {
    aka: ['폼 롤러', '마사지 롤러'],
    look: '원통 모양 스펀지입니다. 몸을 굴려 근육을 풉니다',
  },
  treadmill: {
    aka: ['런닝머신', '트레드밀', '러닝 머신', '런닝 머신'],
    look: '벨트가 돌아가는 위를 걷거나 뛰는 기계입니다',
  },
  'stationary-bike': {
    // 에어바이크(어썰트바이크)는 따로 있다 — 팔 손잡이까지 같이 밀고 당기는 기계라 서킷 유산소에서 따로 쓴다
    aka: ['사이클', '실내 사이클', '실내자전거', '스핀 바이크', '스피닝', '자전거', '리컴번트'],
    look: '바퀴 없이 페달만 밟는 자전거입니다',
  },
  'rowing-machine': {
    aka: ['로잉 머신', '로잉', '로워', '조정 머신'],
    look: '앉아서 손잡이 줄을 당기며 레일 위로 미끄러지는 기계입니다',
  },
  'stair-climber': {
    aka: ['천국의계단', '스텝밀', '스텝 밀', '계단 머신', '스테퍼', '스텝퍼'],
    look: '끝없이 올라오는 계단을 오르는 기계입니다',
  },
  'elliptical-machine': {
    aka: ['일립티컬', '엘립티컬', '크로스트레이너', '크로스 트레이너', '일립티컬 머신'],
    look: '양발을 긴 발판에 올리고 손잡이를 앞뒤로 밀며 타원을 그리는 기계입니다',
  },
  'air-bike-machine': {
    aka: ['에어바이크', '에어 바이크', '어썰트바이크', '어썰트 바이크', '팬바이크', '팬 바이크', '바람개비 자전거'],
    look: '앞에 커다란 바람개비 바퀴가 달린 자전거입니다. 페달과 함께 두 손잡이도 앞뒤로 움직입니다',
  },
  'smith-machine': {
    aka: ['스미스', '레일 달린 바벨', '가이드 바벨', '스미스 머신', '스미스 랙', '멀티프레스'],
    look: '바벨이 두 개의 레일을 따라서만 위아래로 움직이는 기계입니다',
  },
};

export function equipmentGuide(id: string): EquipmentGuide | undefined {
  return EQUIPMENT_GUIDE[id];
}

/**
 * 그림 칸에 이름 바로 아래 붙는 한 줄 — "무엇을 하는 기구인지 · 어디 운동인지".
 *
 * 이름(레그 익스텐션 · 펙덱)은 처음 온 사람에게 외국어다. 생김새(look)는 한 문장이라 칸에 다 안 들어간다.
 * 그래서 칸에는 움직임과 부위만 짧게 — "앉아서 무릎 펴기 · 앞허벅지". 전문 용어 없이, 열여섯 자 안팎.
 */
export const EQUIPMENT_SHORT: Readonly<Record<string, string>> = {
  floor: '맨몸 운동 · 스트레칭',
  'barbell-set': '긴 봉에 원판을 끼워 들기',
  'ez-bar': '굽은 짧은 봉 · 팔 운동',
  dumbbells: '한 손에 드는 아령',
  'power-rack': '바벨을 걸어 두는 철장',
  'bench-flat': '누워서 미는 평평한 의자',
  'bench-incline': '등받이를 세우는 의자',
  'pull-up-bar': '매달려서 턱걸이 · 등',
  landmine: '바벨 한쪽 끝을 바닥에 꽂기',
  'back-extension-bench': '엎드려 상체 펴기 · 허리',
  'cable-station': '줄 당기기 · 높이 바꾸기',
  'lat-pulldown-machine': '위에서 당겨 내리기 · 등',
  'seated-row-machine': '앉아서 당기기 · 등',
  'chest-press-machine': '앉아서 앞으로 밀기 · 가슴',
  'shoulder-press-machine': '앉아서 위로 밀기 · 어깨',
  'pec-deck-machine': '양팔을 앞으로 모으기 · 가슴',
  'chest-supported-row-machine': '가슴 대고 당기기 · 등',
  'leg-press-machine': '발판을 다리로 밀기 · 허벅지',
  'hack-squat-machine': '어깨로 받치고 앉기 · 허벅지',
  'leg-extension-machine': '앉아서 무릎 펴기 · 앞허벅지',
  'leg-curl-machine': '무릎 접기 · 뒤허벅지',
  'calf-raise-machine': '서서 뒤꿈치 들기 · 종아리',
  'seated-calf-machine': '앉아서 뒤꿈치 들기 · 종아리',
  'dip-station': '평행봉 · 가슴 · 팔 뒤쪽',
  'preacher-bench': '팔을 얹고 굽히기 · 팔 앞쪽',
  'ab-wheel': '바퀴 굴리기 · 복근',
  't-bar-row-machine': '숙여서 당기기 · 등',
  'assisted-pull-up-machine': '발판이 받쳐 주는 턱걸이',
  'lateral-raise-machine': '팔을 옆으로 들기 · 어깨 옆',
  'hip-thrust-machine': '엉덩이 들어 올리기',
  'incline-chest-press-machine': '비스듬히 위로 밀기 · 윗가슴',
  'high-row-machine': '위에서 비스듬히 당기기 · 등',
  'rear-delt-machine': '팔을 뒤로 벌리기 · 어깨 뒤',
  'v-squat-machine': '어깨에 메고 앉기 · 허벅지',
  'dip-machine': '앉아서 아래로 밀기 · 팔 뒤쪽',
  'preacher-curl-machine': '팔을 얹고 당기기 · 팔 앞쪽',
  kettlebells: '손잡이 달린 쇠공',
  'trap-bar': '육각 틀 안에 서서 들기',
  'bench-decline': '머리 쪽이 낮은 의자',
  'ab-bench': '발을 걸고 윗몸 일으키기',
  ghd: '발목을 걸고 몸 펴기 · 뒤허벅지',
  'captains-chair': '팔로 버티고 다리 들기 · 복근',
  'hip-abduction-machine': '다리 벌리기 · 엉덩이 옆',
  'hip-adduction-machine': '다리 모으기 · 허벅지 안쪽',
  'glute-kickback-machine': '다리를 뒤로 차기 · 엉덩이',
  'pendulum-squat-machine': '시계추처럼 앉기 · 허벅지',
  'belt-squat-machine': '허리 벨트로 앉기 · 허벅지',
  'ab-crunch-machine': '앉아서 몸 말기 · 복근',
  'torso-rotation-machine': '상체 돌리기 · 옆구리',
  'triceps-extension-machine': '아래로 팔 펴기 · 팔 뒤쪽',
  'plyo-box': '올라서기 · 뛰어오르기',
  'resistance-bands': '당기면 늘어나는 고무줄',
  'medicine-ball': '무게가 든 공',
  'battle-rope': '굵은 밧줄 흔들기',
  'suspension-trainer': '몸을 기울여 당기기 · 밀기',
  'foam-roller': '굴려서 근육 풀기',
  treadmill: '걷기 · 달리기',
  'stationary-bike': '앉아서 페달 밟기',
  'rowing-machine': '앉아서 줄 당기며 미끄러지기',
  'stair-climber': '돌아 올라오는 계단 오르기',
  'elliptical-machine': '발판 밀며 타원 그리기',
  'air-bike-machine': '팔과 다리로 같이 밟는 자전거',
  'smith-machine': '레일 따라 움직이는 바벨',
};

export function equipmentShort(id: string): string | undefined {
  return EQUIPMENT_SHORT[id];
}

/* ── 고르는 화면의 묶음 ─────────────────────────── */

/**
 * 기구 고르는 화면의 묶음 — 헬스장에서 서 있는 자리대로.
 *
 * 예전에는 "머신" 한 묶음에 기구 28개가 들어 있었다. 핵 스쿼트를 찾는 사람이 리어델트 · 토르소 사이를
 * 뒤져야 했다. 헬스장은 대개 하체 기계 줄 · 상체 기계 줄이 따로 있고, 사람도 "다리 기계"로 기억한다.
 * 그래서 기계를 하체와 상체(복근 기계 포함)로 가르고, 유산소를 따로 둔다.
 * 맨몸 · 소도구를 맨 뒤에 — 헬스장 기구를 다 고른 뒤 남는 작은 것들이다.
 */
export type EquipmentGroupKey = 'free' | 'frame' | 'cable' | 'lower' | 'upper' | 'cardio' | 'etc';

export interface EquipmentGroup {
  key: EquipmentGroupKey;
  label: string;
}

export const EQUIPMENT_GROUPS: readonly EquipmentGroup[] = [
  { key: 'free', label: '프리웨이트 (바벨 · 덤벨)' },
  { key: 'frame', label: '랙 · 벤치' },
  { key: 'cable', label: '케이블 (줄 당기는 기구)' },
  { key: 'lower', label: '하체 머신' },
  { key: 'upper', label: '상체 · 복근 머신' },
  { key: 'cardio', label: '유산소' },
  { key: 'etc', label: '맨몸 · 소도구' },
];

const LOWER_MUSCLES: ReadonlySet<MuscleGroup> = new Set<MuscleGroup>(['quads', 'hamstrings', 'glutes', 'calves']);
const AREA_CACHE = new Map<string, 'lower' | 'upper'>();

/**
 * 기계가 하체 쪽인가 상체 쪽인가 — 그 기계로 하는 종목의 근육 비율로 정한다(손으로 적어 두면 새 기계에서 빠뜨린다).
 * 하체 근육(앞 · 뒤허벅지 · 엉덩이 · 종아리) 몫이 더 크면 하체, 아니면 상체(복근 기계도 상체 쪽 줄에 있다).
 */
export function machineArea(id: string): 'lower' | 'upper' {
  const cached = AREA_CACHE.get(id);
  if (cached) return cached;
  let lower = 0;
  let upper = 0;
  for (const exerciseId of exercisesUsing(id)) {
    const exercise = EXERCISES.find((item) => item.id === exerciseId);
    for (const [muscle, value] of Object.entries(exercise?.contribution ?? {}) as [MuscleGroup, number][]) {
      if (LOWER_MUSCLES.has(muscle)) lower += value;
      else upper += value;
    }
  }
  const area = lower > upper ? 'lower' : 'upper';
  AREA_CACHE.set(id, area);
  return area;
}

/** 기구가 들어갈 묶음 */
export function equipmentGroupOf(item: Pick<EquipmentItem, 'id' | 'category'>): EquipmentGroupKey {
  switch (item.category) {
    case 'freeweight': return 'free';
    case 'rack':
    case 'bench': return 'frame';
    case 'cable': return 'cable';
    case 'machine': return machineArea(item.id);
    case 'cardio': return 'cardio';
    default: return 'etc';
  }
}

/**
 * 이름을 몰라도 찾을 수 있게 — 정식 이름과 별명, 생김새를 모두 뒤진다.
 * "굽은 봉"으로도 "EZ 바"로도 같은 것이 나와야 한다.
 */
export function findEquipment(query: string, pool: readonly EquipmentItem[] = EQUIPMENT_CATALOG): EquipmentItem[] {
  /*
   * 낱말 단위로 본다. "굽은 봉"을 통째로 붙여 찾으면 "가운데가 W자로 굽은
   * 짧은 봉"에서 못 찾는다 — 사람은 기억나는 낱말 몇 개만 던진다.
   */
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...pool];

  return pool.filter((item) => {
    const guide = EQUIPMENT_GUIDE[item.id];
    // 칸의 한 줄(EQUIPMENT_SHORT)도 뒤진다 — "가슴" · "종아리"처럼 부위로 찾는 사람이 많다
    const haystack = [item.name, ...(guide?.aka ?? []), guide?.look ?? '', EQUIPMENT_SHORT[item.id] ?? '']
      .join(' ')
      .toLowerCase()
      .replace(/[\s·()]/g, '');
    return tokens.every((token) => haystack.includes(token.replace(/[\s·()]/g, '')));
  });
}

/* ── 목록을 그대로 붙여넣기 ─────────────────────────── */

/**
 * 헬스장 기구를 아는 사람은 체크박스를 서른 번 누르지 않는다. 카톡에
 * 적어 둔 목록을 그대로 붙여넣는다 — "덤벨, 바벨, 이지바, 스쿼트랙…".
 * 그걸 카탈로그로 읽는다.
 *
 * 사람이 적는 말이라 받침 하나, 띄어쓰기 하나가 다르다. 자주 틀리는
 * 철자는 여기서 고치고, 그래도 모르는 것은 **모른다고 돌려준다** —
 * 엉뚱한 기구를 조용히 켜는 것보다 낫다.
 */
const SPELLING: readonly (readonly [RegExp, string])[] = [
  [/인크라인/g, '인클라인'],
  [/레크컬/g, '레그컬'],
  [/프리쳐/g, '프리처'],
  [/케이븍/g, '케이블'],
  [/시트드/g, '시티드'],
  [/트라이셉스/g, '트라이셉'],
  [/스쿼드/g, '스쿼트'],
  [/익스텐숀/g, '익스텐션'],
];

/**
 * "플레이트 로드"는 기구가 아니라 무게 거는 방식이다. 떼고 읽는다 —
 * 남겨 두면 "플레이트 로드 핵 스쿼트"가 바벨(원판)로 읽힌다.
 */
const LOADING_WORDS = /플레이트\s*로(드|디드)|원판식|핀식/g;

export function normalizeEquipmentName(raw: string): string {
  let text = (raw ?? '').toLowerCase().replace(LOADING_WORDS, '');
  for (const [from, to] of SPELLING) text = text.replace(from, to);
  return text.replace(/[\s·()\[\]_\-.]/g, '');
}

export interface PastedEquipment {
  /** 켤 기구 (겹치지 않게) */
  ids: string[];
  /** 적은 말 → 알아본 기구 */
  matched: { input: string; id: string; name: string }[];
  /** 못 알아본 말 */
  unknown: string[];
}

function candidatesOf(item: EquipmentItem): string[] {
  const guide = EQUIPMENT_GUIDE[item.id];
  return [item.name, ...(guide?.aka ?? [])].map(normalizeEquipmentName).filter((word) => word.length >= 2);
}

/**
 * 한 덩어리에서 기구를 찾는다. 여러 개일 수 있다.
 *
 * 쉼표를 빼먹은 줄이 실제로 온다 — "인클라인 벤치 프리처 컬 벤치". 그래서
 * 덩어리 안에 들어 있는 이름을 **긴 것부터, 겹치지 않게** 골라 낸다.
 * 긴 것부터인 이유는 "인클라인 체스트프레스 머신"이 "체스트프레스 머신"도
 * 품고 있어서다 — 긴 쪽이 더 구체적이고, 짧은 쪽은 겹쳐서 빠진다.
 *
 * 아무 이름도 품고 있지 않으면, 적은 말을 품은 이름(세 글자 이상)을
 * 하나 찾는다. "파워랙"은 "파워랙 · 스쿼트랙"에 들어 있다.
 */
export function matchEquipmentNames(raw: string): EquipmentItem[] {
  const word = normalizeEquipmentName(raw);
  if (word.length < 2) return [];

  const spans: { item: EquipmentItem; at: number; length: number }[] = [];
  for (const item of EQUIPMENT_CATALOG) {
    for (const name of candidatesOf(item)) {
      let at = word.indexOf(name);
      while (at >= 0) {
        spans.push({ item, at, length: name.length });
        at = word.indexOf(name, at + 1);
      }
    }
  }

  spans.sort((a, b) => b.length - a.length || a.at - b.at);
  const taken: { at: number; end: number; item: EquipmentItem }[] = [];
  for (const span of spans) {
    const end = span.at + span.length;
    if (taken.some((other) => span.at < other.end && other.at < end)) continue;
    taken.push({ at: span.at, end, item: span.item });
  }
  if (taken.length > 0) {
    const found: EquipmentItem[] = [];
    for (const piece of taken.sort((a, b) => a.at - b.at)) {
      if (!found.includes(piece.item)) found.push(piece.item);
    }
    return found;
  }

  if (word.length >= 3) {
    for (const item of EQUIPMENT_CATALOG) {
      if (candidatesOf(item).some((name) => name.includes(word))) return [item];
    }
  }
  return [];
}

export function matchEquipmentName(raw: string): EquipmentItem | null {
  return matchEquipmentNames(raw)[0] ?? null;
}

export function parseEquipmentList(text: string): PastedEquipment {
  const pieces = (text ?? '')
    .split(/[,\n、;/]+/)
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0);

  const ids: string[] = [];
  const matched: PastedEquipment['matched'] = [];
  const unknown: string[] = [];
  for (const piece of pieces) {
    const items = matchEquipmentNames(piece);
    if (items.length === 0) {
      unknown.push(piece);
      continue;
    }
    for (const item of items) {
      matched.push({ input: piece, id: item.id, name: item.name });
      if (!ids.includes(item.id)) ids.push(item.id);
    }
  }
  return { ids, matched, unknown };
}
