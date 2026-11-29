import { useState } from "react";
import {
  ArrowLeft,
  Check,
  CircleDot,
  Copy,
  ImagePlus,
  Mail,
  MoreHorizontal,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Button, StatusBar } from "../components/ui";

const feedbackTypes = ["功能异常", "账号问题", "订单预约", "化妆师作品", "体验建议"];

export function FeedbackPage({ onToast }: { onToast: (message: string) => void }) {
  const [feedbackType, setFeedbackType] = useState("功能异常");
  const [content, setContent] = useState("");

  const submitFeedback = () => {
    if (!content.trim()) {
      onToast("请先描述你遇到的问题或建议");
      return;
    }
    onToast("反馈已暂存，提交功能尚未接入");
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText("kucarub@gmail.com");
      onToast("邮箱已复制");
    } catch {
      onToast("邮箱：kucarub@gmail.com");
    }
  };

  return (
    <div className="page feedback-page">
      <header className="feedback-mini-header">
        <StatusBar />
        <div className="feedback-nav">
          <button onClick={() => onToast("返回上一页")} aria-label="返回">
            <ArrowLeft size={21} />
          </button>
          <strong>意见反馈</strong>
          <button
            className="feedback-more"
            onClick={() => onToast("更多操作")}
            aria-label="更多操作"
          >
            <MoreHorizontal size={20} />
            <CircleDot size={19} />
          </button>
        </div>
      </header>

      <div className="feedback-scroll">
        <section className="feedback-intro">
          <span>FEEDBACK</span>
          <h1>意见反馈</h1>
          <p>每一条建议都会被认真阅读，帮助我们做得更好</p>
        </section>

        <section className="feedback-section type-section">
          <div className="feedback-section-heading">
            <span>01</span>
            <div>
              <h2>你遇到了什么问题？</h2>
              <p>选择最接近的问题类型</p>
            </div>
          </div>
          <div className="feedback-type-grid" role="radiogroup" aria-label="问题类型">
            {feedbackTypes.map((type) => (
              <button
                key={type}
                role="radio"
                aria-checked={feedbackType === type}
                className={feedbackType === type ? "active" : ""}
                onClick={() => setFeedbackType(type)}
              >
                {feedbackType === type && <Check size={12} />}
                {type}
              </button>
            ))}
          </div>
        </section>

        <section className="feedback-section">
          <div className="feedback-section-heading">
            <span>02</span>
            <div>
              <h2>详细描述</h2>
              <p>说明发生时间、操作步骤和预期结果</p>
            </div>
          </div>
          <label className="feedback-textarea">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value.slice(0, 500))}
              placeholder="请描述遇到的问题或你的建议，清晰的描述能帮助我们更快定位问题…"
              maxLength={500}
              aria-label="建议内容"
            />
            <span className={content.length >= 450 ? "near-limit" : ""}>
              <strong>{content.length}</strong>/500
            </span>
          </label>
        </section>

        <section className="feedback-section upload-section">
          <div className="feedback-section-heading">
            <span>03</span>
            <div>
              <h2>添加问题截图</h2>
              <p>选填，最多 5 张，单张不超过 10MB</p>
            </div>
          </div>
          <button className="feedback-upload" onClick={() => onToast("图片上传功能尚未接入")}>
            <span>
              <ImagePlus size={22} />
            </span>
            <strong>上传截图</strong>
            <small>支持 JPG、PNG</small>
          </button>
        </section>

        <div className="feedback-assurance">
          <ShieldCheck size={16} />
          反馈内容仅用于定位问题，我们会妥善保护你的隐私
        </div>

        <Button className="feedback-submit" onClick={submitFeedback}>
          <Send size={17} />
          提交反馈
        </Button>

        <section className="email-support-card">
          <div className="email-support-icon">
            <Mail size={20} />
          </div>
          <div className="email-support-copy">
            <span>需要补充更多材料？</span>
            <strong>也可以通过邮件联系我们</strong>
            <small>我们通常会在 1 个工作日内回复</small>
          </div>
          <button onClick={copyEmail} aria-label="复制邮箱">
            <Copy size={14} />
          </button>
          <div className="email-address">
            <span>kucarub@gmail.com</span>
            <button onClick={copyEmail}>复制邮箱</button>
          </div>
        </section>
      </div>
    </div>
  );
}
