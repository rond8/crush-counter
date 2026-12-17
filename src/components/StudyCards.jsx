import { useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'anime-study-lounge-flashcards-v1'

function readCards() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(saved) ? saved.filter((card) => card?.id && card.question && card.answer) : []
  } catch {
    return []
  }
}

function shuffled(items) {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[result[index], result[swapIndex]] = [result[swapIndex], result[index]]
  }
  return result
}

export default function StudyCards() {
  const [cards, setCards] = useState(readCards)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [view, setView] = useState('cards')
  const [cardIndex, setCardIndex] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [quiz, setQuiz] = useState([])
  const [quizIndex, setQuizIndex] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [quizScore, setQuizScore] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [quizComplete, setQuizComplete] = useState(false)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cards)) } catch {}
  }, [cards])

  const currentCard = cards[cardIndex]
  const currentQuizCard = quiz[quizIndex]
  const quizFinished = quizComplete || (quiz.length > 0 && quizIndex >= quiz.length)
  const uniqueAnswerCount = new Set(cards.map((card) => card.answer.toLocaleLowerCase())).size
  const canQuiz = cards.length >= 2 && uniqueAnswerCount >= 2
  const progressText = useMemo(() => cards.length ? `${cardIndex + 1} / ${cards.length}` : 'No cards yet', [cardIndex, cards.length])

  const addCard = (event) => {
    event.preventDefault()
    const cleanQuestion = question.trim()
    const cleanAnswer = answer.trim()
    if (!cleanQuestion || !cleanAnswer) return
    setCards((existing) => [{ id: `${Date.now()}-${Math.random()}`, question: cleanQuestion, answer: cleanAnswer }, ...existing])
    setQuestion('')
    setAnswer('')
    setCardIndex(0)
    setShowAnswer(false)
  }

  const deleteCard = (id) => {
    setCards((existing) => existing.filter((card) => card.id !== id))
    setCardIndex((index) => Math.max(0, Math.min(index, cards.length - 2)))
    setShowAnswer(false)
  }

  const startQuiz = () => {
    const round = shuffled(cards).map((card) => {
      const wrongAnswers = shuffled(cards.filter((other) => other.id !== card.id && other.answer !== card.answer))
        .slice(0, 3).map((other) => other.answer)
      return { ...card, options: shuffled([card.answer, ...wrongAnswers]) }
    })
    setQuiz(round)
    setQuizIndex(0)
    setQuizScore(0)
    setSelectedAnswer('')
    setAnswered(false)
    setQuizComplete(false)
    setView('quiz')
  }

  const answerQuiz = () => {
    if (!selectedAnswer || answered) return
    if (selectedAnswer === currentQuizCard.answer) setQuizScore((score) => score + 1)
    setAnswered(true)
  }

  const nextQuestion = () => {
    if (quizIndex + 1 >= quiz.length) setQuizComplete(true)
    else {
      setQuizIndex((index) => index + 1)
      setSelectedAnswer('')
      setAnswered(false)
    }
  }

  return (
    <section className="rounded-[2rem] border border-white/10 bg-slate-950/55 p-5 shadow-xl backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[10px] font-black uppercase tracking-[.24em] text-violet-300">Recall practice</p><h2 className="mt-1 text-xl font-black text-white">Flashcards & quiz</h2><p className="mt-1 text-xs text-slate-400">Make a deck from your notes, then test yourself.</p></div>
        <div className="flex rounded-full border border-white/10 bg-black/20 p-1">
          {[['cards', 'Flashcards'], ['quiz', 'Quiz']].map(([key, label]) => <button key={key} type="button" onClick={() => setView(key)} aria-pressed={view === key} className={`rounded-full px-3 py-2 text-[10px] font-bold ${view === key ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'}`}>{label}</button>)}
        </div>
      </div>

      {view === 'cards' ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
          <form onSubmit={addCard} className="space-y-3 rounded-2xl border border-white/10 bg-white/[.03] p-4">
            <label className="block text-xs font-bold text-slate-300">Question
              <textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={300} rows={2} placeholder="What do you want to remember?" className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400" />
            </label>
            <label className="block text-xs font-bold text-slate-300">Answer
              <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={500} rows={3} placeholder="Write a short answer or definition" className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400" />
            </label>
            <button type="submit" disabled={!question.trim() || !answer.trim()} className="rounded-full bg-violet-500 px-4 py-2.5 text-xs font-black text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40">Add flashcard</button>
            <p className="text-[10px] text-slate-500">Cards save in this browser on this device.</p>
          </form>

          <div className="space-y-3">
            {currentCard ? (
              <>
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-500"><span>Card {progressText}</span><button type="button" onClick={() => deleteCard(currentCard.id)} className="text-rose-300 hover:text-rose-200">Delete card</button></div>
                <button type="button" onClick={() => setShowAnswer((shown) => !shown)} aria-label={showAnswer ? 'Show flashcard question' : 'Reveal flashcard answer'} className="flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border border-violet-300/20 bg-gradient-to-br from-violet-950/70 to-slate-950/80 p-6 text-center transition hover:border-violet-300/50">
                  <span className="text-[10px] font-black uppercase tracking-[.2em] text-violet-300">{showAnswer ? 'Answer' : 'Question'} · tap to flip</span>
                  <span className="mt-4 whitespace-pre-wrap text-lg font-bold leading-relaxed text-white">{showAnswer ? currentCard.answer : currentCard.question}</span>
                </button>
                <div className="flex justify-center gap-2"><button type="button" onClick={() => { setCardIndex((index) => (index - 1 + cards.length) % cards.length); setShowAnswer(false) }} disabled={cards.length < 2} className="rounded-full border border-white/10 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-white/5 disabled:opacity-40">Previous</button><button type="button" onClick={() => { setCardIndex((index) => (index + 1) % cards.length); setShowAnswer(false) }} disabled={cards.length < 2} className="rounded-full border border-white/10 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-white/5 disabled:opacity-40">Next</button></div>
              </>
            ) : <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-500">Your first flashcard will show here. Add a question and answer to begin.</div>}
          </div>
        </div>
      ) : (
        <div className="mt-5">
          {quiz.length === 0 || quizFinished ? (
            <div className="rounded-2xl border border-white/10 bg-white/[.03] p-6 text-center">
              {quizFinished && <><p className="text-sm font-bold text-emerald-300">Quiz complete</p><p className="mt-2 text-2xl font-black text-white">{quizScore} / {quiz.length}</p></>}
              <p className="mt-2 text-sm text-slate-400">{!canQuiz ? 'Add at least two cards with different answers to build a multiple-choice quiz.' : quizFinished ? 'Nice work. Shuffle the deck and try again.' : `${cards.length} cards ready for a quiz.`}</p>
              <button type="button" onClick={startQuiz} disabled={!canQuiz} className="mt-4 rounded-full bg-violet-500 px-5 py-2.5 text-xs font-black text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40">{quizFinished ? 'Retake quiz' : 'Start quiz'}</button>
            </div>
          ) : (
            <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-white/[.03] p-5 sm:p-7">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-slate-500"><span>Question {quizIndex + 1} / {quiz.length}</span><span>Score {quizScore}</span></div>
              <h3 className="mt-5 whitespace-pre-wrap text-lg font-black leading-relaxed text-white">{currentQuizCard.question}</h3>
              <div className="mt-4 grid gap-2">
                {currentQuizCard.options.map((option, index) => {
                  const isCorrect = option === currentQuizCard.answer
                  const selected = option === selectedAnswer
                  const style = answered && isCorrect ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-200' : answered && selected ? 'border-rose-400/50 bg-rose-400/10 text-rose-200' : selected ? 'border-violet-300 bg-violet-400/10 text-white' : 'border-white/10 bg-black/20 text-slate-300 hover:bg-white/5'
                  return <button key={`${currentQuizCard.id}-${index}`} type="button" disabled={answered} onClick={() => setSelectedAnswer(option)} className={`rounded-xl border px-4 py-3 text-left text-sm transition ${style}`}>{option}</button>
                })}
              </div>
              {answered && <p role="status" className="mt-3 text-xs font-bold text-slate-300">{selectedAnswer === currentQuizCard.answer ? 'Correct!' : `Not quite. Answer: ${currentQuizCard.answer}`}</p>}
              <div className="mt-5 flex justify-end">{answered ? <button type="button" onClick={nextQuestion} className="rounded-full bg-violet-500 px-5 py-2.5 text-xs font-black text-white hover:bg-violet-400">{quizIndex + 1 === quiz.length ? 'See score' : 'Next question'}</button> : <button type="button" onClick={answerQuiz} disabled={!selectedAnswer} className="rounded-full bg-violet-500 px-5 py-2.5 text-xs font-black text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40">Check answer</button>}</div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
