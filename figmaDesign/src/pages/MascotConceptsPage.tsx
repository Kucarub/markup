import { useState, type ComponentType } from "react";
import { Check, MessageCircleMore } from "lucide-react";
import { Button, StatusBar } from "../components/ui";

type MascotProps = {
  size?: number;
};

function OrchidSprite({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path d="M45 39C29 37 20 25 25 13C39 13 48 24 45 39Z" fill="#C96D84" />
      <path d="M49 36C44 21 52 9 66 9C72 22 64 34 49 36Z" fill="#B4566E" />
      <path d="M53 40C67 32 81 39 82 53C70 61 57 54 53 40Z" fill="#6B3342" />
      <circle cx="48" cy="55" r="25" fill="white" stroke="#E8D3D9" strokeWidth="2" />
      <circle cx="40" cy="53" r="2.8" fill="#4A3A3F" />
      <circle cx="56" cy="53" r="2.8" fill="#4A3A3F" />
      <path d="M42 62C46 65 50 65 54 62" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="34" cy="59" r="3.5" fill="#F7E7EC" />
      <circle cx="62" cy="59" r="3.5" fill="#F7E7EC" />
      <path
        d="M28 68C23 72 22 77 24 82M68 68C73 72 74 77 72 82"
        stroke="#B4566E"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MirrorBuddy({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <circle cx="46" cy="42" r="29" fill="#B4566E" />
      <circle cx="46" cy="42" r="22" fill="white" />
      <circle cx="39" cy="40" r="2.8" fill="#4A3A3F" />
      <circle cx="53" cy="40" r="2.8" fill="#4A3A3F" />
      <path d="M40 49C44 52 48 52 52 49" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M42 70L36 87" stroke="#6B3342" strokeWidth="8" strokeLinecap="round" />
      <path d="M68 26L77 13" stroke="#B4566E" strokeWidth="5" strokeLinecap="round" />
      <path d="M75 15C76 8 81 5 87 8C88 14 83 18 76 19L75 15Z" fill="#C96D84" />
      <path d="M16 47C10 50 9 57 14 61" stroke="#C96D84" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function PuffPal({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path
        d="M24 33C26 22 36 14 48 14C60 14 70 22 72 33C80 37 84 46 81 55C79 64 70 70 61 70C56 78 45 81 36 76C31 74 28 72 26 68C17 66 12 59 13 50C13 42 17 36 24 33Z"
        fill="#F1CED8"
        stroke="#B4566E"
        strokeWidth="2"
      />
      <path d="M23 34C37 29 58 29 73 35" stroke="#B4566E" strokeWidth="6" strokeLinecap="round" />
      <path
        d="M38 27C42 22 46 20 48 20C52 20 56 23 59 27"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="39" cy="48" r="2.8" fill="#4A3A3F" />
      <circle cx="57" cy="48" r="2.8" fill="#4A3A3F" />
      <path d="M42 58C46 61 50 61 54 58" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="31" cy="55" r="4" fill="#F8E6EB" />
      <circle cx="65" cy="55" r="4" fill="#F8E6EB" />
    </svg>
  );
}

function Brushling({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path d="M28 34C29 17 39 7 48 6C57 7 67 17 68 34H28Z" fill="#6B3342" />
      <path
        d="M34 30C36 18 42 12 48 11M47 30C49 18 54 13 60 12"
        stroke="#C96D84"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="27" y="31" width="42" height="31" rx="10" fill="#B4566E" />
      <rect x="31" y="36" width="34" height="22" rx="7" fill="white" />
      <circle cx="41" cy="46" r="2.6" fill="#4A3A3F" />
      <circle cx="55" cy="46" r="2.6" fill="#4A3A3F" />
      <path d="M42 53C46 56 50 56 54 53" stroke="#B4566E" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M39 62H57L54 88H42L39 62Z" fill="#6B3342" />
      <path d="M42 71H54" stroke="#C96D84" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function CaseCompanion({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path
        d="M35 25V20C35 16 38 13 42 13H54C58 13 61 16 61 20V25"
        stroke="#6B3342"
        strokeWidth="5"
      />
      <rect x="16" y="24" width="64" height="54" rx="16" fill="#B4566E" />
      <path d="M16 44H80" stroke="#F7E7EC" strokeWidth="3" />
      <rect x="26" y="35" width="44" height="31" rx="12" fill="white" />
      <circle cx="39" cy="49" r="2.7" fill="#4A3A3F" />
      <circle cx="57" cy="49" r="2.7" fill="#4A3A3F" />
      <path d="M42 57C46 60 50 60 54 57" stroke="#B4566E" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M48 26C44 20 36 21 35 28C35 34 42 37 48 41C54 37 61 34 61 28C60 21 52 20 48 26Z"
        fill="#C96D84"
      />
    </svg>
  );
}

function OrchidBud({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path d="M47 34C35 29 30 17 36 8C47 10 53 20 47 34Z" fill="#C96D84" />
      <path d="M49 34C59 27 70 30 74 40C67 49 56 47 49 34Z" fill="#B4566E" />
      <path d="M46 35C36 31 25 36 24 47C33 53 43 48 46 35Z" fill="#6B3342" />
      <path
        d="M29 48C29 37 37 30 48 30C59 30 67 38 67 49V67C67 77 59 84 48 84C37 84 29 77 29 67V48Z"
        fill="white"
      />
      <circle cx="40" cy="57" r="2.7" fill="#4A3A3F" />
      <circle cx="56" cy="57" r="2.7" fill="#4A3A3F" />
      <path d="M42 66C46 69 50 69 54 66" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function LipstickMuse({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path d="M38 30V18C38 9 45 5 54 8V30H38Z" fill="#B4566E" />
      <path d="M38 18C42 18 48 16 54 11" stroke="#F7E7EC" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="31" y="28" width="31" height="17" rx="5" fill="#6B3342" />
      <rect x="27" y="42" width="39" height="40" rx="10" fill="#C96D84" />
      <rect x="32" y="48" width="29" height="25" rx="8" fill="white" />
      <circle cx="41" cy="59" r="2.5" fill="#4A3A3F" />
      <circle cx="53" cy="59" r="2.5" fill="#4A3A3F" />
      <path d="M42 66C45 68 49 68 52 66" stroke="#B4566E" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

function SpongeDrop({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path
        d="M48 8C40 21 24 39 24 57C24 72 34 83 48 83C62 83 72 72 72 57C72 39 56 21 48 8Z"
        fill="#C96D84"
      />
      <path d="M31 49C35 38 41 27 48 18" stroke="#EABAC7" strokeWidth="4" strokeLinecap="round" />
      <circle cx="40" cy="58" r="2.8" fill="#4A3A3F" />
      <circle cx="56" cy="58" r="2.8" fill="#4A3A3F" />
      <path d="M42 67C46 70 50 70 54 67" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="33" cy="65" r="4" fill="#F1CBD5" />
      <circle cx="63" cy="65" r="4" fill="#F1CBD5" />
    </svg>
  );
}

function CompactCutie({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path d="M22 43C22 27 33 15 48 15C63 15 74 27 74 43H22Z" fill="#B4566E" />
      <path d="M29 40C30 29 38 22 48 22C58 22 66 29 67 40H29Z" fill="white" />
      <path d="M18 46H78V64C78 76 68 84 56 84H40C28 84 18 76 18 64V46Z" fill="#C96D84" />
      <rect x="27" y="52" width="42" height="23" rx="11.5" fill="white" />
      <circle cx="40" cy="62" r="2.5" fill="#4A3A3F" />
      <circle cx="56" cy="62" r="2.5" fill="#4A3A3F" />
      <path d="M42 69C46 71 50 71 54 69" stroke="#B4566E" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function PalettePixie({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path
        d="M48 12C67 12 82 26 82 44C82 54 77 61 68 61H60C55 61 52 65 54 70C57 77 51 84 41 82C24 79 14 66 14 49C14 28 29 12 48 12Z"
        fill="#B4566E"
      />
      <circle cx="34" cy="34" r="6" fill="#F7E7EC" />
      <circle cx="50" cy="27" r="5" fill="#6B3342" />
      <circle cx="65" cy="35" r="6" fill="#C96D84" stroke="white" strokeWidth="2" />
      <circle cx="39" cy="55" r="2.7" fill="white" />
      <circle cx="54" cy="55" r="2.7" fill="white" />
      <path d="M41 64C45 67 49 67 53 64" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function HairpinSpirit({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <path d="M48 31L38 82" stroke="#6B3342" strokeWidth="6" strokeLinecap="round" />
      <path d="M49 30L59 82" stroke="#B4566E" strokeWidth="4" strokeLinecap="round" />
      <path d="M47 29C36 27 30 19 33 10C42 10 48 18 47 29Z" fill="#C96D84" />
      <path d="M49 29C50 18 58 11 67 14C67 23 59 29 49 29Z" fill="#B4566E" />
      <circle cx="48" cy="35" r="15" fill="white" stroke="#E8D3D9" strokeWidth="2" />
      <circle cx="43" cy="34" r="2.2" fill="#4A3A3F" />
      <circle cx="53" cy="34" r="2.2" fill="#4A3A3F" />
      <path d="M44 41C47 43 49 43 52 41" stroke="#B4566E" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function FaceMuse({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#241C1F" />
      <path
        d="M58 15C40 17 29 30 31 47C32 57 39 60 42 66C44 70 42 76 37 82C56 82 70 67 70 48C70 34 66 22 58 15Z"
        fill="#F7E7EC"
      />
      <path d="M46 38C50 35 54 35 58 38" stroke="#B4566E" strokeWidth="3" strokeLinecap="round" />
      <circle cx="53" cy="42" r="2.5" fill="#4A3A3F" />
      <path d="M48 56C52 58 56 58 60 55" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M31 29C22 30 17 24 20 16C27 15 33 21 31 29Z" fill="#C96D84" />
    </svg>
  );
}

function CloudBrush({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path
        d="M25 67C16 67 11 61 12 53C13 46 19 42 25 42C27 30 36 23 47 24C58 24 66 31 68 41C77 41 84 47 84 56C84 64 78 69 69 69H27L25 67Z"
        fill="white"
        stroke="#C96D84"
        strokeWidth="2"
      />
      <circle cx="39" cy="52" r="2.7" fill="#4A3A3F" />
      <circle cx="55" cy="52" r="2.7" fill="#4A3A3F" />
      <path d="M41 61C45 64 49 64 53 61" stroke="#B4566E" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M62 31L70 14" stroke="#6B3342" strokeWidth="4" strokeLinecap="round" />
      <path d="M68 16C69 8 75 5 82 9C82 16 77 21 69 21L68 16Z" fill="#B4566E" />
    </svg>
  );
}

function VanityBot({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#FCF5F7" />
      <circle cx="48" cy="40" r="29" fill="#B4566E" />
      <circle cx="48" cy="40" r="22" fill="white" />
      <circle cx="28" cy="20" r="2.7" fill="#F7E7EC" />
      <circle cx="40" cy="13" r="2.7" fill="#F7E7EC" />
      <circle cx="56" cy="13" r="2.7" fill="#F7E7EC" />
      <circle cx="68" cy="20" r="2.7" fill="#F7E7EC" />
      <circle cx="41" cy="39" r="2.7" fill="#4A3A3F" />
      <circle cx="55" cy="39" r="2.7" fill="#4A3A3F" />
      <path d="M42 48C46 51 50 51 54 48" stroke="#B4566E" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M48 69V82M34 84H62" stroke="#6B3342" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

function RibbonPuff({ size = 92 }: MascotProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="45" fill="#F7E7EC" />
      <path d="M38 29C26 17 13 20 13 33C13 45 27 47 41 38L38 29Z" fill="#B4566E" />
      <path d="M58 29C70 17 83 20 83 33C83 45 69 47 55 38L58 29Z" fill="#C96D84" />
      <circle cx="48" cy="36" r="11" fill="#6B3342" />
      <circle cx="48" cy="61" r="25" fill="white" stroke="#E8D3D9" strokeWidth="2" />
      <circle cx="40" cy="59" r="2.8" fill="#4A3A3F" />
      <circle cx="56" cy="59" r="2.8" fill="#4A3A3F" />
      <path d="M42 68C46 71 50 71 54 68" stroke="#B4566E" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

const mascotConcepts: {
  id: number;
  name: string;
  english: string;
  personality: string;
  description: string;
  Mascot: ComponentType<MascotProps>;
}[] = [
  {
    id: 1,
    name: "兰兰",
    english: "ORCHID SPRITE",
    personality: "温柔 · 聪明",
    description: "从 B3 兰花 Logo 直接生长出的花灵，品牌延续性最强。",
    Mascot: OrchidSprite,
  },
  {
    id: 2,
    name: "镜仔",
    english: "MIRROR BUDDY",
    personality: "机灵 · 专业",
    description: "会说话的化妆镜，刷头天线暗示 AI 感知与回答。",
    Mascot: MirrorBuddy,
  },
  {
    id: 3,
    name: "扑扑",
    english: "PUFF PAL",
    personality: "软萌 · 治愈",
    description: "粉扑化身的圆润伙伴，亲和力最强，适合新手陪伴。",
    Mascot: PuffPal,
  },
  {
    id: 4,
    name: "刷刷",
    english: "BRUSHLING",
    personality: "干练 · 活泼",
    description: "化妆刷拟人化，职业识别直接，适合工具型 AI 助手。",
    Mascot: Brushling,
  },
  {
    id: 5,
    name: "妆妆",
    english: "CASE COMPANION",
    personality: "可靠 · 全能",
    description: "会移动的化妆箱，像随身助理，强调一站式问答能力。",
    Mascot: CaseCompanion,
  },
  {
    id: 6,
    name: "芽芽",
    english: "ORCHID BUD",
    personality: "好奇 · 成长",
    description: "头顶兰花嫩芽的精灵，象征新手学习与能力成长。",
    Mascot: OrchidBud,
  },
  {
    id: 7,
    name: "唇宝",
    english: "LIPSTICK MUSE",
    personality: "自信 · 时髦",
    description: "口红化身的自信搭档，轮廓醒目，适合美妆问答入口。",
    Mascot: LipstickMuse,
  },
  {
    id: 8,
    name: "蛋蛋",
    english: "SPONGE DROP",
    personality: "单纯 · 贴心",
    description: "美妆蛋的水滴轮廓非常亲和，在小尺寸下也容易识别。",
    Mascot: SpongeDrop,
  },
  {
    id: 9,
    name: "盒盒",
    english: "COMPACT CUTIE",
    personality: "细致 · 稳重",
    description: "打开的粉盒像一张笑脸，适合更稳重的专业助手定位。",
    Mascot: CompactCutie,
  },
  {
    id: 10,
    name: "彩彩",
    english: "PALETTE PIXIE",
    personality: "创意 · 多彩",
    description: "彩妆盘精灵，强调灵感、配色和妆容创作建议。",
    Mascot: PalettePixie,
  },
  {
    id: 11,
    name: "簪簪",
    english: "HAIRPIN SPIRIT",
    personality: "优雅 · 东方",
    description: "兰花发簪变成纤细花灵，适合古风与造型知识问答。",
    Mascot: HairpinSpirit,
  },
  {
    id: 12,
    name: "面面",
    english: "FACE MUSE",
    personality: "冷静 · 审美",
    description: "用侧脸轮廓表达审美顾问，气质成熟、不偏幼态。",
    Mascot: FaceMuse,
  },
  {
    id: 13,
    name: "云刷",
    english: "CLOUD BRUSH",
    personality: "轻松 · 陪伴",
    description: "云朵与化妆刷结合，像随时在线的轻量 AI 助手。",
    Mascot: CloudBrush,
  },
  {
    id: 14,
    name: "小妆灯",
    english: "VANITY BOT",
    personality: "明亮 · 专注",
    description: "带灯妆镜拟人化，强调看清问题、提供专业建议。",
    Mascot: VanityBot,
  },
  {
    id: 15,
    name: "绒绒",
    english: "RIBBON PUFF",
    personality: "温暖 · 精致",
    description: "丝带与粉扑结合，形象更精致，适合女性化陪伴角色。",
    Mascot: RibbonPuff,
  },
];

export function MascotConceptsPage({ onToast }: { onToast: (message: string) => void }) {
  const [selected, setSelected] = useState(1);
  const current = mascotConcepts.find((concept) => concept.id === selected)!;

  return (
    <div className="page mascot-review-page">
      <StatusBar />
      <header className="mascot-review-header">
        <span>AI MASCOT EXPLORATION</span>
        <h1>AI 吉祥物方向</h1>
        <p>15 个候选方案，点击查看悬浮入口效果</p>
      </header>

      <div className="mascot-concept-grid">
        {mascotConcepts.map(({ id, name, english, personality, description, Mascot }) => (
          <button
            key={id}
            className={`mascot-concept-card ${selected === id ? "selected" : ""}`}
            onClick={() => setSelected(id)}
            aria-pressed={selected === id}
          >
            <span className="mascot-number">{String(id).padStart(2, "0")}</span>
            <span className="mascot-art">
              <Mascot />
            </span>
            <span className="mascot-card-title">
              <strong>{name}</strong>
              <small>{english}</small>
            </span>
            <span className="mascot-personality">{personality}</span>
            <span className="mascot-description">{description}</span>
            <span className="mascot-selected">{selected === id && <Check size={14} />}</span>
          </button>
        ))}
      </div>

      <section className="mascot-live-preview">
        <div>
          <span>浮动入口预览</span>
          <strong>{current.name}</strong>
          <small>点击后将打开 AI 对话</small>
        </div>
        <button onClick={() => onToast(`${current.name}：你好，需要我帮你做什么？`)}>
          <current.Mascot size={56} />
          <i>
            <MessageCircleMore size={13} />
          </i>
        </button>
      </section>

      <footer className="mascot-review-footer">
        <span>
          当前选择{" "}
          <strong>
            {String(selected).padStart(2, "0")} · {current.name}
          </strong>
        </span>
        <Button
          onClick={() => onToast(`已暂存 ${String(selected).padStart(2, "0")}「${current.name}」`)}
        >
          选择这个方向
        </Button>
      </footer>
    </div>
  );
}
