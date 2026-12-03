import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { db } from './data/firebase.js'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const cats = ['점심', '간식', '소품', '의상']
const blank = () => ({ date: today(), type: 'out', cat: cats[0], title: '', amount: '', settled: true })
const dow = (d) => '일월화수목금토'[new Date(`${d}T00:00:00`).getDay()] || ''
const won = (n) => Number(n || 0).toLocaleString('ko-KR')
// 정산 여부: settled 가 없는 예전 데이터는 정산으로 봅니다.
// 지출은 목록에 -금액, 수입은 +금액으로 보입니다. (type 이 없는 예전 데이터는 지출)
const signed = (i) => (i.type === 'in' ? 1 : -1) * (Number(i.amount) || 0)
const show = (i) => `${i.type === 'in' ? '+' : '-'}${won(i.amount)}`

/** 관리자 > 경비. 번호·일자·내용·금액 목록과 합계 (로그인한 관리자만 읽고 쓸 수 있습니다). */
export default function ExpenseAdmin() {
  const [items, setItems] = useState(null)
  const [status, setStatus] = useState('')
  const [form, setForm] = useState(blank)
  const [editId, setEditId] = useState(null)
  const [eform, setEform] = useState(blank)

  useEffect(() => onSnapshot(
    collection(db, 'expenses'),
    (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0))),
    (e) => setStatus(`불러오기 실패: ${e.code}`),
  ), [])

  const run = (p) => {
    setStatus('저장 중…')
    return p.then(() => setStatus('저장됨')).catch((e) => setStatus(`저장 실패: ${e.code || e.message}`))
  }
  const toData = (f) => {
    const amount = Math.round(Number(f.amount))
    if (!f.date || !f.title.trim() || !Number.isFinite(amount) || f.amount === '') return null
    return { date: f.date, type: f.type, cat: f.cat, title: f.title.trim(), amount, settled: f.settled !== false }
  }
  // 위쪽 폼은 새 경비 추가 전용
  const submit = (e) => {
    e.preventDefault()
    const data = toData(form)
    if (!data) return
    run(addDoc(collection(db, 'expenses'), { ...data, createdAt: Date.now() }))
    setForm(blank())
  }
  // 수정은 목록에서 해당 줄 바로 아래에 열리는 폼에서
  const cancelEdit = () => setEditId(null)
  const saveEdit = (e) => {
    e.preventDefault()
    const data = toData(eform)
    if (!data) return
    run(updateDoc(doc(db, 'expenses', editId), data))
    setEditId(null)
  }
  const edit = (i) => {
    if (editId === i.id) return cancelEdit()
    setEditId(i.id)
    setEform({ date: i.date, type: i.type === 'in' ? 'in' : 'out', cat: i.cat || cats[0], title: i.title, amount: String(i.amount), settled: i.settled !== false })
  }
  const del = (i) => { if (confirm(`"${i.date} ${i.title}" 경비를 삭제할까요?`)) run(deleteDoc(doc(db, 'expenses', i.id))) }

  if (!items) return <p className="adm-empty">{status || '불러오는 중…'}</p>
  const total = items.reduce((s, i) => s + signed(i), 0)
  const unsettled = items.filter((i) => i.settled === false)
  const fmt = (n) => `${n < 0 ? '-' : '+'}${won(Math.abs(n))}`
  // 구분별 합계: 수입 / 지출 따로 (구분이 없는 예전 데이터는 '미분류')
  const groups = [['in', '수입'], ['out', '지출']].map(([t, label]) => {
    const l = items.filter((i) => (i.type === 'in') === (t === 'in'))
    const rows = [...cats, '미분류'].map((c) => {
      const m = l.filter((i) => (cats.includes(i.cat) ? i.cat : '미분류') === c)
      return { c, n: m.length, sum: m.reduce((s, i) => s + (Number(i.amount) || 0), 0) }
    }).filter((x) => x.n > 0)
    return { label, rows, sum: rows.reduce((s, x) => s + x.sum, 0) }
  })

  return (
    <>
      <p className="adm-warn">관리자만 볼 수 있는 경비 내역입니다. {status && <b>· {status}</b>}</p>

      <form className="adm-form exp-form" onSubmit={submit}>
        <Fields f={form} set={setForm} name="exp-type" />
        <div>
          <button className="pri" type="submit">경비추가(저장)</button>
        </div>
      </form>

      {items.length === 0 ? (
        <div className="adm-empty"><p>등록된 경비가 없습니다.</p></div>
      ) : (
        <div className="adm-scroll">
          <table className="adm-table exp-table">
            <thead><tr><th>번호</th><th>일자</th><th>구분</th><th>내용</th><th style={{ textAlign: 'right' }}>금액</th><th></th></tr></thead>
            <tbody>
              {items.map((i, idx) => [
                <tr key={i.id} className={editId === i.id ? 'editing' : undefined}>
                  <td data-label="번호">{idx + 1}</td>
                  <td data-label="일자">{i.date.replaceAll('-', '.')}({dow(i.date)})</td>
                  <td data-label="구분">{i.cat || <span className="none">-</span>}</td>
                  <td data-label="내용" className="nm">{i.settled === false && <span className="unsettled">(미정산) </span>}<b>{i.title}</b></td>
                  <td data-label="금액" style={{ textAlign: 'right' }}>{show(i)}</td>
                  <td className="acts">
                    <button onClick={() => edit(i)} aria-label="수정" title="수정">✏️</button>
                    <button onClick={() => del(i)} aria-label="삭제" title="삭제">🗑️</button>
                  </td>
                </tr>,
                editId === i.id && (
                  <tr key={i.id + '-edit'} className="exp-edit">
                    <td colSpan={6}>
                      <form className="adm-form exp-form" onSubmit={saveEdit}>
                        <Fields f={eform} set={setEform} name="exp-edit-type" />
                        <div>
                          <button className="pri" type="submit">수정 저장</button>
                          <button type="button" onClick={cancelEdit}>취소</button>
                        </div>
                      </form>
                    </td>
                  </tr>
                ),
              ])}
            </tbody>
            <tfoot>
              <tr className="sum">
                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 700 }}>합계 ({items.length}건)</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmt(total)}</td>
                <td></td>
              </tr>
              <tr className="sum unsettled-sum">
                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 700 }}>미정산 ({unsettled.length}건)</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{unsettled.length ? fmt(unsettled.reduce((s, i) => s + signed(i), 0)) : '0'}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>

          <table className="adm-table exp-cat">
            <tbody>
              {groups.map((g) => [
                <tr key={g.label} className="grp"><td>{g.label}</td><td>{g.rows.length ? won(g.sum) : ''}</td></tr>,
                ...g.rows.map((x) => (
                  <tr key={g.label + x.c}><td>{x.c}({x.n}건)</td><td>{won(x.sum)}</td></tr>
                )),
                !g.rows.length && <tr key={g.label + '-'}><td><span className="none">내역 없음</span></td><td></td></tr>,
              ])}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** 경비 입력칸 (추가 폼과 목록 안 수정 폼이 함께 씁니다). */
function Fields({ f, set, name }) {
  return (
    <>
      <div className="adm-row">
        <input type="date" value={f.date} onChange={(e) => set({ ...f, date: e.target.value })} aria-label="일자" />
        <span className="adm-radio" style={{ display: 'flex', gap: 10, alignItems: 'center', whiteSpace: 'nowrap' }}>
          {[['out', '지출'], ['in', '수입']].map(([v, l]) => (
            <label key={v}><input type="radio" name={name} checked={f.type === v} onChange={() => set({ ...f, type: v })} /> {l}</label>
          ))}
        </span>
        <input type="number" inputMode="numeric" placeholder="금액 (원)" value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value })} aria-label="금액" />
      </div>
      <div className="adm-row">
        <select style={{ flex: 1, minWidth: 0 }} value={f.cat} onChange={(e) => set({ ...f, cat: e.target.value })} aria-label="구분">
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <span className="adm-radio" style={{ display: 'flex', gap: 10, alignItems: 'center', whiteSpace: 'nowrap' }}>
          {[[true, '정산'], [false, '미정산']].map(([v, l]) => (
            <label key={l}><input type="radio" name={name + '-settled'} checked={(f.settled !== false) === v} onChange={() => set({ ...f, settled: v })} /> {l}</label>
          ))}
        </span>
      </div>
      <input placeholder="내용 (예: 소품 구매 - 칼 2개)" value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} />
    </>
  )
}
