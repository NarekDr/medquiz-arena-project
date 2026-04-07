import { useMemo, useState } from 'react';
import { DIFFICULTIES, TOPICS } from '../data/defaultQuestions';
import { exportQuestionsAsJson, importQuestionsFromText } from '../lib/storage';
import { makeCustomQuestionId, normalizeQuestion, validateQuestion } from '../lib/quiz';

const EMPTY_FORM = {
  topic: 'Clinical Medicine',
  difficulty: 'Medium',
  timeLimit: 45,
  questionText: '',
  choices: ['', '', '', ''],
  correctAnswer: '',
  explanation: '',
};

function parseImportedQuestions(text) {
  const imported = importQuestionsFromText(text);
  const normalized = imported.map((item) => normalizeQuestion({ ...item, isCustom: true }));
  for (const question of normalized) {
    const validationError = validateQuestion(question);
    if (validationError) {
      throw new Error(`Import failed for question "${question.questionText || question.id}": ${validationError}`);
    }
  }
  return normalized.map((question) => ({
    ...question,
    id: question.id?.startsWith('custom-') ? question.id : makeCustomQuestionId(),
    isCustom: true,
  }));
}

export function QuestionBankManager({
  defaultQuestions,
  customQuestions,
  bookmarkedQuestionIds,
  onToggleBookmark,
  onSaveCustomQuestions,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [importText, setImportText] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('neutral');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTopic, setFilterTopic] = useState('All Topics');

  const bookmarkSet = useMemo(() => new Set(bookmarkedQuestionIds), [bookmarkedQuestionIds]);
  const combined = useMemo(() => [...defaultQuestions, ...customQuestions], [defaultQuestions, customQuestions]);
  const visibleQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return combined.filter((question) => {
      const matchesTopic = filterTopic === 'All Topics' || question.topic === filterTopic;
      const matchesQuery =
        !query ||
        question.questionText.toLowerCase().includes(query) ||
        question.correctAnswer.toLowerCase().includes(query) ||
        question.choices.some((choice) => choice.toLowerCase().includes(query));
      return matchesTopic && matchesQuery;
    });
  }, [combined, searchQuery, filterTopic]);

  function updateChoice(index, value) {
    setForm((current) => ({
      ...current,
      choices: current.choices.map((choice, choiceIndex) => (choiceIndex === index ? value : choice)),
      correctAnswer: current.correctAnswer === current.choices[index] ? value : current.correctAnswer,
    }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function notify(type, text) {
    setMessageType(type);
    setMessage(text);
  }

  function handleSubmit(event) {
    event.preventDefault();

    const candidate = normalizeQuestion({
      ...form,
      id: editingId || makeCustomQuestionId(),
      isCustom: true,
    });

    const validationError = validateQuestion(candidate);
    if (validationError) {
      notify('error', validationError);
      return;
    }

    const nextCustomQuestions = editingId
      ? customQuestions.map((question) => (question.id === editingId ? candidate : question))
      : [...customQuestions, candidate];

    onSaveCustomQuestions(nextCustomQuestions);
    notify('success', editingId ? 'Custom question updated.' : 'Custom question added.');
    resetForm();
  }

  function handleEdit(question) {
    setEditingId(question.id);
    setForm({
      topic: question.topic,
      difficulty: question.difficulty,
      timeLimit: question.timeLimit,
      questionText: question.questionText,
      choices: [...question.choices],
      correctAnswer: question.correctAnswer,
      explanation: question.explanation,
    });
    notify('neutral', 'Editing custom question.');
  }

  function handleDelete(questionId) {
    const nextQuestions = customQuestions.filter((question) => question.id !== questionId);
    onSaveCustomQuestions(nextQuestions);
    if (editingId === questionId) resetForm();
    notify('success', 'Custom question deleted.');
  }

  function handleExport() {
    exportQuestionsAsJson(combined);
    notify('success', 'Question bank exported as JSON.');
  }

  function handleImport() {
    try {
      const imported = parseImportedQuestions(importText);
      const nextQuestions = [...customQuestions, ...imported];
      onSaveCustomQuestions(nextQuestions);
      setImportText('');
      notify('success', `${imported.length} custom question(s) imported.`);
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Import failed.');
    }
  }

  return (
    <section className="stack-lg">
      <section className="panel stack-md">
        <div className="panel-header-row">
          <div>
            <div className="section-kicker">Question bank manager</div>
            <h2 className="section-title">Create, edit, import, export, and bookmark questions</h2>
          </div>
          <div className="badge-row">
            <span className="badge">Default {defaultQuestions.length}</span>
            <span className="badge">Custom {customQuestions.length}</span>
            <span className="badge">Bookmarked {bookmarkedQuestionIds.length}</span>
            <span className="badge">Total {combined.length}</span>
          </div>
        </div>

        {message ? <div className={`message message-${messageType}`}>{message}</div> : null}

        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="form-grid form-grid-2">
            <label className="field">
              <span>Topic</span>
              <select value={form.topic} onChange={(event) => setForm((current) => ({ ...current, topic: event.target.value }))}>
                {TOPICS.filter((topic) => topic !== 'All Topics').map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Difficulty</span>
              <select value={form.difficulty} onChange={(event) => setForm((current) => ({ ...current, difficulty: event.target.value }))}>
                {DIFFICULTIES.filter((difficulty) => difficulty !== 'All Difficulties').map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {difficulty}
                  </option>
                ))}
              </select>
            </label>

            <label className="field field-full">
              <span>Time limit (seconds)</span>
              <input
                type="number"
                min="10"
                max="180"
                value={form.timeLimit}
                onChange={(event) => setForm((current) => ({ ...current, timeLimit: Number(event.target.value) }))}
              />
            </label>
          </div>

          <label className="field">
            <span>Question text</span>
            <textarea rows="3" value={form.questionText} onChange={(event) => setForm((current) => ({ ...current, questionText: event.target.value }))} />
          </label>

          <div className="form-grid form-grid-2">
            {form.choices.map((choice, index) => (
              <label className="field" key={`choice-${index}`}>
                <span>Choice {index + 1}</span>
                <input type="text" value={choice} onChange={(event) => updateChoice(index, event.target.value)} />
              </label>
            ))}
          </div>

          <label className="field">
            <span>Correct answer</span>
            <select value={form.correctAnswer} onChange={(event) => setForm((current) => ({ ...current, correctAnswer: event.target.value }))}>
              <option value="">Select the correct choice</option>
              {form.choices.filter(Boolean).map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Explanation</span>
            <textarea rows="3" value={form.explanation} onChange={(event) => setForm((current) => ({ ...current, explanation: event.target.value }))} />
          </label>

          <div className="action-row action-row-start">
            <button type="submit" className="primary-button">
              {editingId ? 'Save changes' : 'Add custom question'}
            </button>
            <button type="button" className="secondary-button" onClick={resetForm}>
              Reset form
            </button>
            <button type="button" className="secondary-button" onClick={handleExport}>
              Export all questions
            </button>
          </div>
        </form>
      </section>

      <section className="panel stack-md">
        <div>
          <div className="section-kicker">Bulk import</div>
          <h2 className="section-title">Paste JSON array of questions</h2>
        </div>
        <textarea
          rows="10"
          className="json-box"
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          placeholder='[{"topic":"Clinical Medicine","difficulty":"Easy","timeLimit":45,"questionText":"...","choices":["A","B","C","D"],"correctAnswer":"A","explanation":"..."}]'
        />
        <div className="action-row action-row-start">
          <button type="button" className="primary-button" onClick={handleImport} disabled={!importText.trim()}>
            Import questions
          </button>
        </div>
      </section>

      <section className="panel stack-md">
        <div className="panel-header-row">
          <div>
            <div className="section-kicker">Search library</div>
            <h2 className="section-title">Browse the full question bank</h2>
          </div>
          <div className="badge-row">
            <span className="badge">Visible {visibleQuestions.length}</span>
          </div>
        </div>

        <div className="form-grid form-grid-2 compact-top-gap">
          <label className="field">
            <span>Search</span>
            <input type="text" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search text or answer" />
          </label>
          <label className="field">
            <span>Filter by topic</span>
            <select value={filterTopic} onChange={(event) => setFilterTopic(event.target.value)}>
              {TOPICS.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="stack-md compact-top-gap">
          {visibleQuestions.map((question) => (
            <article key={question.id} className="review-card">
              <div className="badge-row">
                <span className="badge">{question.topic}</span>
                <span className="badge">{question.difficulty}</span>
                <span className="badge">{question.timeLimit}s</span>
                <span className="badge">{question.isCustom ? 'Custom' : 'Default'}</span>
              </div>
              <h3 className="review-question">{question.questionText}</h3>
              <p>
                <strong>Correct answer:</strong> {question.correctAnswer}
              </p>
              <p>
                <strong>Choices:</strong> {question.choices.join(' | ')}
              </p>
              <div className="action-row action-row-start">
                <button type="button" className={`secondary-button compact-button ${bookmarkSet.has(question.id) ? 'bookmark-active' : ''}`} onClick={() => onToggleBookmark(question.id)}>
                  {bookmarkSet.has(question.id) ? '★ Bookmarked' : '☆ Bookmark'}
                </button>
                {question.isCustom ? (
                  <>
                    <button type="button" className="secondary-button" onClick={() => handleEdit(question)}>
                      Edit
                    </button>
                    <button type="button" className="danger-button" onClick={() => handleDelete(question.id)}>
                      Delete
                    </button>
                  </>
                ) : null}
              </div>
            </article>
          ))}
          {visibleQuestions.length === 0 ? <p className="muted-copy">No questions match the current search.</p> : null}
        </div>
      </section>
    </section>
  );
}
