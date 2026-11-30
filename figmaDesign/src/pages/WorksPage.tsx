import { useState } from "react";
import { ChevronRight, Info, Plus } from "lucide-react";
import { Button, EmptyState, MiniProgramNav, TabBar } from "../components/ui";

const styleFilters = ["全部", "清新", "森系", "新娘", "复古", "轻奢", "韩系"];

function BrochureIcon() {
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <rect
        x="8"
        y="8"
        width="22"
        height="29"
        rx="4"
        fill="#F3D9E0"
        transform="rotate(-10 19 22.5)"
      />
      <rect
        x="13"
        y="7"
        width="23"
        height="30"
        rx="4"
        fill="white"
        stroke="#E6C3CC"
        strokeWidth="1.2"
      />
      <rect x="17" y="11" width="15" height="10" rx="2" fill="#C96D84" />
      <rect x="17" y="23" width="7" height="6" rx="1.5" fill="#F1CED8" />
      <rect x="25" y="23" width="7" height="6" rx="1.5" fill="#F1CED8" />
      <path d="M17 32.5H27" stroke="#E5C9D0" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="35" cy="10" r="6.5" fill="#B4566E" stroke="white" strokeWidth="2" />
      <path
        d="M35 6.6L36.1 8.9L38.4 10L36.1 11.1L35 13.4L33.9 11.1L31.6 10L33.9 8.9Z"
        fill="white"
      />
    </svg>
  );
}

export function WorksPage({ onToast }: { onToast: (message: string) => void }) {
  const [activeFilter, setActiveFilter] = useState("全部");

  return (
    <div className="page page-with-tabs works-page">
      <MiniProgramNav title="作品集" />

      <div className="scroll-content works-scroll">
        <header className="works-header">
          <div className="works-title-row">
            <div>
              <span className="section-kicker">MY WORK</span>
              <h1>作品集</h1>
            </div>
            <Button
              className="works-upload-btn"
              onClick={() => onToast("上传作品功能仅作界面展示")}
            >
              <Plus size={16} />
              上传作品
            </Button>
          </div>
          <div className="works-meta">
            <span>0 个作品</span>
            <button onClick={() => onToast("主页预览功能仅作界面展示")}>
              预览我的主页
              <ChevronRight size={14} />
            </button>
          </div>
        </header>

        <button className="ai-brochure-card" onClick={() => onToast("AI 宣传册功能开发中")}>
          <BrochureIcon />
          <span className="ai-brochure-copy">
            <strong>
              <em>AI</em>
              生成宣传册
            </strong>
            <small>整合个人资料与作品，一键导出 PDF</small>
          </span>
          <span className="ai-brochure-action">
            生成
            <ChevronRight size={13} />
          </span>
        </button>

        <div className="works-filters" aria-label="作品风格筛选">
          {styleFilters.map((filter) => (
            <button
              key={filter}
              className={activeFilter === filter ? "active" : ""}
              aria-pressed={activeFilter === filter}
              onClick={() => setActiveFilter(filter)}
            >
              {filter}
            </button>
          ))}
        </div>

        <div className="works-notice">
          <Info size={14} />
          作品少于 6 张图片（或 1 个视频），建议补充作品以提升曝光
        </div>

        <EmptyState
          title="还没有作品"
          description="上传第一组作品，让客户看到你"
          action="上传作品"
          onAction={() => onToast("上传作品功能仅作界面展示")}
        />
      </div>

      <TabBar
        active="portfolio"
        onChange={(tab) => {
          if (tab !== "portfolio") onToast("预览模式下仅展示作品集页面");
        }}
      />
    </div>
  );
}
