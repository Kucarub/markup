import { useState } from "react";
import { Check, Headphones, MessageCircleMore } from "lucide-react";
import { Button, StatusBar } from "../components/ui";

function CloudSupportIcon({ variant, size = 92 }: { variant: number; size?: number }) {
  const dark = variant === 3 || variant === 7;
  const solid = variant === 2 || variant === 9;
  const minimal = variant === 6;
  const rightMic = variant === 2 || variant === 8;
  const doubleEar = variant === 3 || variant === 5 || variant === 7;

  const background = dark
    ? "#241C1F"
    : variant === 9
      ? "#B4566E"
      : variant === 4
        ? "#FFFFFF"
        : "#FCF5F7";
  const cloudFill = dark ? "#F7E7EC" : solid ? "#F1CED8" : "#FFFFFF";
  const cloudStroke = minimal ? "#B4566E" : dark ? "#C96D84" : "#D69AAA";
  const headset = dark ? "#C96D84" : variant === 9 ? "#FFFFFF" : "#6B3342";
  const face = "#4A3A3F";

  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      {variant === 4 ? (
        <rect
          x="3"
          y="3"
          width="90"
          height="90"
          rx="25"
          fill={background}
          stroke="#E8D3D9"
          strokeWidth="2"
        />
      ) : (
        <circle cx="48" cy="48" r="45" fill={background} />
      )}

      {variant === 8 ? (
        <path
          d="M24 69C14 68 11 59 15 51C18 45 24 42 30 43C33 31 42 24 54 25C66 26 75 35 75 47C82 50 85 57 82 64C79 70 73 72 65 72H28L24 69Z"
          fill={cloudFill}
          stroke={cloudStroke}
          strokeWidth="2.5"
        />
      ) : variant === 10 ? (
        <path
          d="M27 69C18 69 13 63 14 55C15 48 20 44 27 44C29 32 37 26 48 26C59 26 67 33 69 43C77 43 83 49 83 57C83 65 77 70 69 70H29L27 69Z"
          fill={cloudFill}
          stroke={cloudStroke}
          strokeWidth="2"
        />
      ) : (
        <path
          d="M24 68C15 68 10 62 11 53C12 46 18 42 25 42C27 29 37 22 48 23C60 23 68 31 70 42C79 42 85 48 85 57C85 65 79 70 70 70H27L24 68Z"
          fill={cloudFill}
          stroke={cloudStroke}
          strokeWidth={minimal ? "3" : "2"}
        />
      )}

      <path
        d={
          rightMic
            ? "M28 47C29 32 37 24 49 24C62 24 70 34 70 48"
            : "M27 48C28 32 36 24 49 24C62 24 70 33 70 48"
        }
        stroke={headset}
        strokeWidth={variant === 6 ? "3" : "5"}
        strokeLinecap="round"
      />

      {!rightMic && (
        <rect
          x="20"
          y="44"
          width="12"
          height="20"
          rx="6"
          fill={variant === 4 ? "#F7E7EC" : headset}
        />
      )}
      {(rightMic || doubleEar) && (
        <rect x="65" y="44" width="12" height="20" rx="6" fill={headset} />
      )}

      {variant === 4 && (
        <>
          <path d="M23 47C15 44 11 36 15 29C22 28 29 34 28 43L23 47Z" fill="#C96D84" />
          <path d="M72 47C80 44 84 36 80 29C73 28 66 34 67 43L72 47Z" fill="#B4566E" />
        </>
      )}

      <circle cx={variant === 8 ? "43" : "40"} cy="54" r="2.7" fill={face} />
      <circle cx={variant === 8 ? "58" : "56"} cy="54" r="2.7" fill={face} />
      <path
        d={variant === 7 ? "M42 62C46 59 50 59 54 62" : "M42 62C46 65 50 65 54 62"}
        stroke="#B4566E"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      <path
        d={rightMic ? "M69 60C69 68 64 72 58 72" : "M27 60C27 68 32 72 39 72"}
        stroke={headset}
        strokeWidth={variant === 6 ? "3" : "4"}
        strokeLinecap="round"
      />
      <circle cx={rightMic ? "57" : "40"} cy="72" r="3.5" fill="#B4566E" />

      <path
        d={variant === 5 ? "M58 30L67 13" : variant === 8 ? "M29 37L22 20" : "M63 31L71 14"}
        stroke={variant === 9 ? "#FFFFFF" : "#6B3342"}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d={
          variant === 5
            ? "M65 16C66 8 72 5 79 9C79 16 74 21 66 21L65 16Z"
            : variant === 8
              ? "M24 22C23 14 17 11 11 15C12 22 17 26 25 26L24 22Z"
              : "M69 16C70 8 76 5 83 9C83 16 78 21 70 21L69 16Z"
        }
        fill={variant === 9 ? "#F7E7EC" : "#B4566E"}
      />

      {variant === 3 && <circle cx="48" cy="81" r="4" fill="#C96D84" />}
      {variant === 10 && (
        <>
          <circle cx="32" cy="62" r="4" fill="#F7E7EC" />
          <circle cx="64" cy="62" r="4" fill="#F7E7EC" />
        </>
      )}
    </svg>
  );
}

const concepts = [
  {
    id: 1,
    name: "经典客服",
    english: "CLASSIC",
    traits: "左挂耳 · 标准麦克风",
    description: "最接近专业在线客服，信息清晰，适合正式产品入口。",
  },
  {
    id: 2,
    name: "右耳云刷",
    english: "RIGHT EAR",
    traits: "右挂耳 · 粉云主体",
    description: "耳机与刷头分居两侧，轮廓更平衡，也更活泼。",
  },
  {
    id: 3,
    name: "专业双耳",
    english: "PRO HEADSET",
    traits: "双耳罩 · 深色底",
    description: "专业客服感最强，适合强调 AI 的可靠与全天在线。",
  },
  {
    id: 4,
    name: "兰花耳罩",
    english: "ORCHID EARS",
    traits: "兰花耳片 · 方圆底",
    description: "将 B3 兰花变成耳罩，品牌关联最强、识别最独特。",
  },
  {
    id: 5,
    name: "刷麦一体",
    english: "BRUSH MIC",
    traits: "双耳罩 · 刷头天线",
    description: "化妆刷与话筒组合，兼顾美妆职业和客服属性。",
  },
  {
    id: 6,
    name: "轻线客服",
    english: "MINIMAL LINE",
    traits: "细线耳机 · 轻量",
    description: "线条更轻，适合小程序页面上不打扰内容的悬浮入口。",
  },
  {
    id: 7,
    name: "夜班客服",
    english: "NIGHT SHIFT",
    traits: "深色模式 · 严肃脸",
    description: "更像专业值班助手，气质稳重，适合效率型 AI。",
  },
  {
    id: 8,
    name: "侧挂云刷",
    english: "SIDE CLOUD",
    traits: "侧向刷头 · 右侧话筒",
    description: "非对称构图更有动态感，悬浮时看起来像探头回应。",
  },
  {
    id: 9,
    name: "品牌客服",
    english: "BRAND TILE",
    traits: "品牌底色 · 白色耳机",
    description: "品牌色面积最大，小尺寸图标和消息头像最醒目。",
  },
  {
    id: 10,
    name: "亲和客服",
    english: "FRIENDLY",
    traits: "圆云轮廓 · 腮红",
    description: "更软萌、更有陪伴感，适合面向新手的 AI 问答。",
  },
];

export function CloudBrushConceptsPage({ onToast }: { onToast: (message: string) => void }) {
  const [selected, setSelected] = useState(1);
  const current = concepts.find((concept) => concept.id === selected)!;

  return (
    <div className="page mascot-review-page">
      <StatusBar />
      <header className="mascot-review-header cloud-review-header">
        <span>CLOUD BRUSH · HEADSET SERIES</span>
        <h1>云刷客服 Icon</h1>
        <p>10 款挂耳式耳机方案，点击查看实际入口效果</p>
      </header>

      <div className="mascot-concept-grid">
        {concepts.map(({ id, name, english, traits, description }) => (
          <button
            key={id}
            className={`mascot-concept-card cloud-concept-card ${selected === id ? "selected" : ""}`}
            onClick={() => setSelected(id)}
            aria-pressed={selected === id}
          >
            <span className="mascot-number">{String(id).padStart(2, "0")}</span>
            <span className="mascot-art">
              <CloudSupportIcon variant={id} />
            </span>
            <span className="mascot-card-title">
              <strong>{name}</strong>
              <small>{english}</small>
            </span>
            <span className="mascot-personality">{traits}</span>
            <span className="mascot-description">{description}</span>
            <span className="mascot-selected">{selected === id && <Check size={14} />}</span>
          </button>
        ))}
      </div>

      <section className="mascot-live-preview">
        <div>
          <span>56px 悬浮入口预览</span>
          <strong>{current.name}</strong>
          <small>
            <Headphones size={10} /> AI 客服在线
          </small>
        </div>
        <button onClick={() => onToast("云刷客服：你好，有什么可以帮你？")}>
          <CloudSupportIcon variant={selected} size={56} />
          <i>
            <MessageCircleMore size={13} />
          </i>
        </button>
      </section>

      <footer className="mascot-review-footer">
        <span>
          当前选择
          <strong>
            {String(selected).padStart(2, "0")} · {current.name}
          </strong>
        </span>
        <Button
          onClick={() => onToast(`已暂存 ${String(selected).padStart(2, "0")}「${current.name}」`)}
        >
          选择这个 Icon
        </Button>
      </footer>
    </div>
  );
}
