"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CircleCheck,
  Columns3,
  List,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Target,
  Trophy,
  X,
} from "lucide-react";
import { BrandMark } from "@/src/components/brand-mark";
import {
  boardSchema,
  dateKey,
  dealSchema,
  examples,
  normalize,
  report,
  stages,
  sum,
  type Deal,
} from "./model";

const storage = "biocrm:demo:v1";
const money = (n: number) => n.toLocaleString("vi-VN") + " ₫";
const short = (n: number) =>
  n >= 1e9
    ? (n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 3 }) + " tỷ"
    : n >= 1e6
      ? (n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " tr"
      : money(n);
const day = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

export function Demo() {
  const [items, setItems] = useState<Deal[] | null>(null);
  const [draft, setDraft] = useState<Deal | null>(null);
  const [search, setSearch] = useState("");
  const [list, setList] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [drag, setDrag] = useState(-1);
  const [notice, setNotice] = useState("");
  const [warning, setWarning] = useState("");
  const [reset, setReset] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    let data = examples();
    let warning = "";
    try {
      const saved = localStorage.getItem(storage);
      if (saved) data = boardSchema.parse(JSON.parse(saved));
      else localStorage.setItem(storage, JSON.stringify(data));
    } catch {
      warning = "Không đọc được bộ nhớ. Đang dùng dữ liệu mẫu.";
    }
    const frame = requestAnimationFrame(() => {
      setItems(data);
      setWarning(warning);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer.current);
    };
  }, []);
  const editing = Boolean(draft || reset);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
  }, [editing]);
  if (!items)
    return (
      <main className="p-10" role="status">
        Đang mở BioCRM…
      </main>
    );
  const today = dateKey();
  const needsCall = (d: Deal) => d.stage !== 3 && d.due <= today;
  const filtered = items.filter(
    (d) =>
      (!urgent || needsCall(d)) &&
      normalize(d.company + " " + d.product + " " + d.owner).includes(
        normalize(search),
      ),
  );
  const totals = report(items);
  const columns = stages.map((stage, i) => ({
    ...stage,
    rows: filtered.filter((d) => d.stage === i),
  }));
  const stats = [
    {
      label: "Giá trị đang mở",
      value: short(totals.open),
      detail: items.length - totals.count + " cơ hội",
      Icon: BriefcaseBusiness,
    },
    {
      label: "Dự báo từ cơ hội mở",
      value: short(totals.forecast),
      detail: "Theo xác suất từng giai đoạn",
      Icon: Target,
    },
    {
      label: "Doanh số đã chốt",
      value: short(totals.won),
      detail: totals.count + " giao dịch thành công",
      Icon: Trophy,
    },
  ];

  function save(data: Deal[], message: string) {
    setItems(data);
    try {
      localStorage.setItem(storage, JSON.stringify(data));
      setWarning("");
    } catch {
      setWarning("Chưa lưu được trên thiết bị. Dữ liệu sẽ mất khi tải lại.");
    }
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2800);
  }
  function create(stage: number) {
    setDraft({
      id: "",
      product: "",
      company: "",
      amount: 0,
      owner: "Minh Anh",
      due: today,
      stage,
      note: "",
    });
  }
  function clear() {
    setSearch("");
    setUrgent(false);
  }
  function close() {
    dialog.current?.close();
    setDraft(null);
    setReset(false);
    setError("");
  }
  function card(d: Deal) {
    const done = d.stage === 3;
    return (
      <button
        type="button"
        key={d.id}
        className="deal"
        draggable={!list}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-bio", d.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setDrag(-1)}
        onClick={() => setDraft(d)}
      >
        <span className="subject">
          <strong>{d.product}</strong>
          <small>{d.company}</small>
        </span>
        <b>{money(d.amount)}</b>
        {list && (
          <span
            style={{
              borderLeft: "3px solid " + stages[d.stage].color,
              paddingLeft: 8,
            }}
          >
            {stages[d.stage].name}
          </span>
        )}
        <span className="foot">
          <span
            className={"date " + (done ? "won" : needsCall(d) ? "hot" : "")}
          >
            {done ? <CircleCheck size={14} /> : <CalendarDays size={14} />}
            {done
              ? "Đã chốt"
              : d.due === today
                ? "Hôm nay"
                : d.due < today
                  ? "Quá hạn · " + day(d.due)
                  : day(d.due)}
          </span>
          <span
            className="initial"
            title={d.owner}
            aria-label={d.owner}
            style={{
              background: ["#e6edff", "#eee4ff", "#d1f5ed"][d.owner.length % 3],
            }}
          >
            {initials(d.owner)}
          </span>
        </span>
      </button>
    );
  }

  return (
    <main className="bio">
      <header>
        <div className="wrap row">
          <BrandMark />
          <span className="badge">Bản demo</span>
          <button
            className="btn back"
            onClick={() => setReset(true)}
            title="Khôi phục mẫu"
            aria-label="Khôi phục mẫu"
          >
            <RotateCcw size={16} />
            <span>Khôi phục mẫu</span>
          </button>
          <Link href="/dang-nhap" className="entry">
            Đăng nhập <ArrowUpRight size={16} />
          </Link>
        </div>
      </header>
      <div className="wrap">
        <div className="heading row">
          <div>
            <h1>Cơ hội bán hàng</h1>
            <p>Thiết bị & vật tư xét nghiệm · VND</p>
          </div>
          <button className="btn primary" onClick={() => create(0)}>
            <Plus size={18} />
            Thêm cơ hội
          </button>
        </div>
        <section aria-label="Tổng quan" className="stats">
          {stats.map(({ label, value, detail, Icon }, i) => (
            <article key={label}>
              <span className="symbol">
                <Icon size={20} />
              </span>
              <div>
                {label}
                <strong data-testid={"metric-" + i}>{value}</strong>
                <small>{detail}</small>
              </div>
            </article>
          ))}
        </section>
        <div className="tools row">
          <label>
            <Search size={17} />
            <input
              type="search"
              aria-label="Tìm cơ hội"
              placeholder="Tìm cơ hội, khách hàng, nhân viên"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <button
            className="btn due"
            aria-pressed={urgent}
            onClick={() => setUrgent(!urgent)}
          >
            <CalendarDays size={16} />
            Đến hạn <b>{items.filter(needsCall).length}</b>
          </button>
          <div className="switch row">
            <button
              aria-label="Dạng bảng"
              aria-pressed={!list}
              onClick={() => setList(false)}
            >
              <Columns3 size={17} />
              Bảng
            </button>
            <button
              aria-label="Dạng danh sách"
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              <List size={18} />
              Danh sách
            </button>
          </div>
        </div>
        {warning && <p role="alert">{warning}</p>}
        {!filtered.length ? (
          <div className="empty">
            Không có cơ hội phù hợp.{" "}
            <button className="entry" onClick={clear}>
              Xóa bộ lọc
            </button>
          </div>
        ) : list ? (
          <section className="rows">{filtered.map(card)}</section>
        ) : (
          <section className="lanes" aria-label="Bảng cơ hội">
            {columns.map(({ name, color, chance, rows }, i) => (
              <article
                key={name}
                className={"lane " + (drag === i ? "over" : "")}
                aria-label={name}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(-1);
                  const id = e.dataTransfer.getData("application/x-bio");
                  if (items.some((d) => d.id === id && d.stage !== i))
                    save(
                      items.map((d) => (d.id === id ? { ...d, stage: i } : d)),
                      "Đã chuyển sang " + name,
                    );
                }}
              >
                <div className="laneTitle row">
                  <i style={{ background: color }} />
                  <h2>{name}</h2>
                  <b>{rows.length}</b>
                  <button
                    aria-label={"Thêm vào " + name}
                    onClick={() => create(i)}
                  >
                    <Plus size={17} />
                  </button>
                </div>
                <div className="summary row">
                  <span>{short(sum(rows))}</span>
                  <span>{chance * 100}%</span>
                </div>
                <div className="bar" style={{ background: color + "28" }}>
                  <div
                    style={{ width: chance * 100 + "%", background: color }}
                  />
                </div>
                {rows.map(card)}
                {!rows.length && (
                  <button className="blank" onClick={() => create(i)}>
                    + Thêm cơ hội
                  </button>
                )}
              </article>
            ))}
          </section>
        )}
        <footer>
          Dữ liệu mẫu chỉ lưu trên trình duyệt này. Mở thẻ để sửa hoặc in báo
          giá. Tỷ lệ ở mỗi cột là xác suất chốt dự kiến.
        </footer>
      </div>
      {notice && (
        <div role="status" className="notice">
          <Check size={17} />
          {notice}
        </div>
      )}
      <dialog ref={dialog} onCancel={close} aria-labelledby="edit-title">
        <div className="row top">
          <h2 id="edit-title">
            {reset
              ? "Khôi phục dữ liệu mẫu"
              : draft?.id
                ? "Chi tiết cơ hội"
                : "Thêm cơ hội"}
          </h2>
          <button aria-label="Đóng" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {reset && (
          <div>
            <p>Các thay đổi trong bản demo trên trình duyệt này sẽ bị xóa.</p>
            <div className="actions row">
              <button className="btn" onClick={close}>
                Hủy
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  save(examples(), "Đã khôi phục");
                  clear();
                  setList(false);
                  close();
                }}
              >
                Khôi phục
              </button>
            </div>
          </div>
        )}
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const result = dealSchema.safeParse({
                ...draft,
                id: draft.id || crypto.randomUUID(),
              });
              if (!result.success) {
                setError(
                  "Kiểm tra tên, khách hàng, người phụ trách, ngày và giá trị cơ hội.",
                );
                return;
              }
              save(
                draft.id
                  ? items.map((d) => (d.id === draft.id ? result.data : d))
                  : [result.data, ...items],
                draft.id ? "Đã cập nhật cơ hội" : "Đã thêm cơ hội",
              );
              clear();
              close();
            }}
          >
            <label>
              Sản phẩm / dịch vụ
              <input
                required
                maxLength={90}
                value={draft.product}
                onChange={(e) =>
                  setDraft({ ...draft, product: e.target.value })
                }
              />
            </label>
            <label>
              Khách hàng
              <input
                required
                maxLength={90}
                value={draft.company}
                onChange={(e) =>
                  setDraft({ ...draft, company: e.target.value })
                }
              />
            </label>
            <div className="pair">
              <label>
                Giá trị (VND)
                <input
                  type="number"
                  min="1"
                  max="999999999999"
                  required
                  value={draft.amount || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, amount: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Giai đoạn
                <select
                  value={draft.stage}
                  onChange={(e) =>
                    setDraft({ ...draft, stage: Number(e.target.value) })
                  }
                >
                  {stages.map((s, i) => (
                    <option key={s.name} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Phụ trách
                <input
                  required
                  maxLength={50}
                  value={draft.owner}
                  onChange={(e) =>
                    setDraft({ ...draft, owner: e.target.value })
                  }
                />
              </label>
              <label>
                Hạn xử lý
                <input
                  required
                  type="date"
                  value={draft.due}
                  onChange={(e) => setDraft({ ...draft, due: e.target.value })}
                />
              </label>
            </div>
            <label>
              Ghi chú
              <textarea
                maxLength={500}
                rows={2}
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              />
            </label>
            <p className="next">Gợi ý · {stages[draft.stage].next}</p>
            {error && <p role="alert">{error}</p>}
            <div className="actions row">
              {draft.id && (
                <button
                  type="button"
                  className="btn"
                  onClick={(e) => {
                    if (
                      e.currentTarget.form?.reportValidity() &&
                      dealSchema.safeParse(draft).success
                    )
                      window.print();
                    else setError("Vui lòng kiểm tra thông tin báo giá.");
                  }}
                >
                  <Printer size={16} />
                  In báo giá
                </button>
              )}
              <button className="btn primary" type="submit">
                Lưu cơ hội
              </button>
            </div>
          </form>
        )}
        {draft && (
          <section className="quote">
            <BrandMark />
            <h1>Báo giá tham khảo</h1>
            <p>Ngày {today.split("-").reverse().join("/")}</p>
            <h2>Kính gửi {draft.company}</h2>
            <p>Phụ trách · {draft.owner}</p>
            <hr />
            <p>{draft.product}</p>
            <h2>Tổng giá trị dự kiến · {money(draft.amount)}</h2>
            <hr />
            <p>BioCRM · Bản demo · Không dùng để thanh toán</p>
          </section>
        )}
      </dialog>
    </main>
  );
}
