/**
 * 엔진 전역 도메인 타입.
 *
 * 설계 원칙: 엔진은 순수 함수만 노출한다. 저장소·네트워크·UI를 모른다.
 * 앱(React Native / 웹)은 로그를 모아서 넣고 처방을 받아 그리기만 한다.
 */

/** 볼륨을 따로 세는 근육군. 부위별 주간 세트 관리의 최소 단위다. */
export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'frontDelt'
  | 'sideDelt'
  | 'rearDelt'
  | 'traps'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'abs';

/** 통증 체크인과 운동 필터링에 쓰는 관절. */
export type Joint =
  | 'neck'
  | 'shoulder'
  | 'elbow'
  | 'wrist'
  | 'lowBack'
  | 'hip'
  | 'knee'
  | 'ankle';

export type TrainingLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'smith'
  | 'bodyweight'
  | 'band';

export type MovementPattern =
  | 'horizontalPush'
  | 'verticalPush'
  | 'horizontalPull'
  | 'verticalPull'
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'isolation'
  | 'carry'
  | 'core';

export interface Exercise {
  id: string;
  /** 한국어 운동명. 일반 명칭이라 특정 앱의 자산이 아니다. */
  name: string;
  nameEn: string;
  equipment: Equipment;
  pattern: MovementPattern;
  /**
   * 근육군별 자극 기여도 (0~1).
   * 1.0 = 주동근, 0.5 = 유의미한 협응근, 0.25 = 보조 정도.
   * 주간 유효 세트를 셀 때 그대로 가중치로 쓰인다.
   */
  contribution: Partial<Record<MuscleGroup, number>>;
  /**
   * 관절별 기계적 스트레스 (0~1).
   * 통증 게이트가 이 값으로 종목을 걸러내고 대체 운동을 고른다.
   */
  jointStress: Partial<Record<Joint, number>>;
  /** 한 번에 올리는 최소 중량 단위(kg). 머신/케이블은 스택 간격. */
  increment: number;
  /** 한쪽씩 하는 종목이면 true (좌우 합산 세트 계산에 쓴다). */
  unilateral?: boolean;
  /**
   * 무엇으로 세는가. 없으면 반복 횟수('reps'). 플랭크처럼 버티는 종목은 'seconds' — 처방 범위
   * (repRange)와 세트 기록(SetLog.reps)이 둘 다 초다. 무게 × 횟수 · 1회 최대 추정에는 넣지 않는다.
   */
  measure?: 'reps' | 'seconds';
  /**
   * 사람이 직접 만든 운동이면 true — id가 'custom-'로 시작한다(customExercises.ts). 카탈로그 종목에는 없다.
   * 녹음된 이름 · 동작 그림 · 자세 요령이 없고, 프로그램이 저절로 고르지 않는다(대체 후보에도 안 든다).
   */
  custom?: boolean;
  /**
   * 직접 만든 운동이 따라 하는 카탈로그 종목(가장 비슷한 운동). 기여도 · 관절 부담 · 동작 갈래 · 기구 · 무게 칸 ·
   * 한쪽씩 · 세는 단위를 이 종목에서 물려받는다 — "기록 · 무게 계산은 ‘그 운동’처럼".
   */
  baseId?: string;
}

export interface SetLog {
  exerciseId: string;
  weightKg: number;
  /** 반복 수. 버티는 종목(Exercise.measure === 'seconds')은 버틴 초 — isTimed()로 가려 읽는다. */
  reps: number;
  /**
   * RIR(Reps In Reserve) = 그 세트에서 더 할 수 있었던 반복 수.
   * 0 = 실패 지점, 5 = 5회 이상 남음. 엔진의 핵심 입력값이다.
   */
  rir: number;
  /** 워밍업 세트는 볼륨에서 제외한다. */
  warmup?: boolean;
  /**
   * 주 1회 무거운 세트(1~3회). 다음 무게를 정하는 근거에서는 뺀다 — 같은 날
   * 백오프 세트가 그 종목의 진짜 처방 범위다.
   */
  top?: boolean;
  /** 아픈 날 낮춘 무게로 한 세트 — 다음 감량은 이 무게에 또 곱하지 않는다 */
  painCut?: boolean;
  /**
   * 서킷 운동의 근력 파트에서 한 세트. 진짜 세트라 다음 무게 처방 · 볼륨에 그대로 들어가지만, 그날을 근력 운동
   * 날로 보지는 않는다(서킷 날 화면 · 근력 날 차례는 이 세트를 빼고 센다).
   */
  circuit?: boolean;
  /**
   * 같은 헬스장에 같은 종목 기계가 둘 이상일 때 어느 쪽인가.
   *
   * 없으면 첫 번째 기계다. 그래서 이 칸이 생기기 전에 쌓인 기록을
   * 손댈 필요가 없다 — 쓰는 쪽에서 machineOf()로 읽는다.
   */
  machine?: string;
  /**
   * 하루 두 번 운동한 날(아침 · 저녁)의 몇 번째 운동인가(dayParts.ts). 없으면 첫 번째다 —
   * 이 칸이 생기기 전 기록은 그대로 첫 번째로 읽힌다(partOf).
   */
  part?: 1 | 2;
}

/** 하루 두 번째 운동의 종류 — 근력(프로그램 다음 날) · 서킷 · 유산소만 */
export type WorkoutPartKind = 'strength' | 'circuit' | 'cardio';

/**
 * 하루에 한 운동 하나(아침 · 저녁) — 하루 기록(SessionLog) 안에 둘까지. 세트 · 서킷 결과 · 유산소는
 * 자기 part 칸으로 어느 운동인지 가린다. 예전 기록에는 없다(그날 운동은 하나다).
 */
export interface WorkoutPart {
  part: 1 | 2;
  kind: WorkoutPartKind;
  /** 시작 · 끝 시각(ms). 아침 · 낮 · 저녁 이름과 운동 분을 여기서 읽는다 */
  startedAt?: number;
  endedAt?: number;
  /** 근력이면 프로그램 날 이름("상체 A"), 서킷이면 서킷 이름 */
  name?: string;
  /**
   * 보충 운동(다른 날 고르기) — 두 번째 운동으로 프로그램의 다른 날을 가볍게 한 것. 차례를 넘기지 않고 한 주 약속 · 시즌에도
   * 세지 않는다(streak.ts workoutCount). 세트는 진짜 세트다(한 주 세트 · 다음 무게가 읽는다). 없으면 보통 운동이다
   */
  extra?: boolean;
}

/**
 * 오프라인 우선 동기화를 위한 공통 필드.
 *
 * 헬스장 지하에는 신호가 없다. 로컬이 원본이고 서버는 사본이라는 전제로
 * 설계해야 하는데, 나중에 붙이면 이미 쌓인 기록을 전부 손봐야 한다.
 * 그래서 처음부터 모든 기록이 자기 신원과 수정 시각을 갖는다.
 */
export interface Syncable {
  /** 기기 간에 겹치지 않는 식별자 */
  id?: string;
  /** 마지막 수정 시각 (ISO). 충돌 시 이 값으로 승자를 정한다 */
  updatedAt?: string;
  /** 어느 기기에서 쓴 기록인가. updatedAt 이 같을 때 순서를 가른다 */
  deviceId?: string;
  /** 삭제 표시. 실제로 지우면 다른 기기가 되살린다 */
  deleted?: boolean;
}

export interface SessionLog extends Syncable {
  /** YYYY-MM-DD */
  date: string;
  sets: SetLog[];
  /**
   * 어느 헬스장에서 했는가.
   *
   * 머신·케이블·스미스는 기계마다 표기 중량이 달라서, 중량 처방에 쓸 이력을
   * 고를 때 이 값으로 걸러낸다. 없으면 헬스장을 가리지 않고 전부 본다.
   */
  gymId?: string;

  /*
   * 그날 한 유산소.
   *
   * 따로 저장하지 않는다. 하루 운동은 근력 + 유산소이고, 둘을 갈라
   * 두면 동기화도 두 번 해야 하고 주간 요약에서도 한쪽이 빠진다.
   * 같은 날에 한 것은 같은 기록에 담는다.
   */
  cardio?: CardioEntry[];

  /** 그날 한 와드 점수. 위와 같은 이유로 여기 담는다. */
  wod?: unknown[];

  /**
   * 그날 마친 서킷(circuit.ts의 CircuitResult). 근육 키우는 세트로는 세지 않지만 운동한 날이다 —
   * 한 주 약속 · 시즌 점수는 이것도 센다(streak.ts의 hasWorkout).
   */
  circuit?: unknown[];

  /**
   * 하루 두 번 운동한 날의 운동마다(아침 · 저녁, dayParts.ts) — 종류 · 시작 · 끝. 날짜 하나에 기록 하나는
   * 그대로다. 없으면 그날 운동은 하나다(예전 기록). 한 주 약속은 두 번째가 근력(프로그램 다음 날)일 때만
   * 한 번 더 센다(streak.ts의 workoutCount).
   */
  parts?: WorkoutPart[];
}

/**
 * 유산소 한 줄.
 *
 * cardio.ts의 CardioLog와 같은 모양이지만, 타입이 순환 참조가 되지
 * 않도록 여기에 최소한만 둔다.
 */
export interface CardioEntry {
  exerciseId: string;
  minutes: number;
  zone: string;
  distanceKm?: number;
  avgHr?: number;
  before?: boolean;
  /** 하루 두 번 운동한 날의 몇 번째 운동인가 — 없으면 첫 번째(SetLog.part와 같다) */
  part?: 1 | 2;
}

export interface PainReport {
  joint: Joint;
  /** 0 = 없음, 10 = 극심. 3점 이상부터 종목 조정이 들어간다. */
  score: number;
}

/** 운동 시작 전 30초 체크인. 디로드 판정의 보조 신호. */
export interface CheckIn extends Syncable {
  date: string;
  /**
   * 그날 아침 체중(kg).
   *
   * 체크인에 같이 둔다. 따로 표를 만들면 동기화·삭제·동의 철회를
   * 두 벌 관리해야 하고, 두 벌은 반드시 갈라진다. 체중도 체크인의
   * 다른 칸들과 똑같은 민감정보라 다루는 규칙이 같다.
   */
  bodyweightKg?: number;
  /**
   * 그날 단백질 목표를 채웠는가.
   *
   * 몇 g인지 적게 하지 않는다. 끼니마다 재는 앱은 3주를 못 간다 —
   * 하루 끝에 한 번 누르는 것이 유일하게 지속되는 기록이다.
   */
  proteinHit?: boolean;
  sleepHours?: number;
  /** 전신 근육통 0~10 */
  soreness?: number;
  /** 생활 스트레스 0~10 */
  stress?: number;
  /** 의욕 0~10 */
  motivation?: number;
  pain?: PainReport[];
}

/** 근육군별 주간 볼륨 랜드마크 (유효 세트 수 기준). */
export interface VolumeLandmark {
  /** MEV: 최소 유효 볼륨. 이 아래는 성장 자극이 부족하다. */
  mev: number;
  /** MAV: 적응 최대 볼륨. 대부분의 주차가 머무는 구간. */
  mav: number;
  /** MRV: 회복 가능 최대 볼륨. 넘기면 누적 피로가 회복을 앞선다. */
  mrv: number;
}

export type VolumeByMuscle = Partial<Record<MuscleGroup, number>>;
export type LandmarksByMuscle = Record<MuscleGroup, VolumeLandmark>;

/** 부위가 랜드마크 대비 어디에 있는지. */
export type VolumeZone = 'underMev' | 'mevToMav' | 'mavToMrv' | 'overMrv';
