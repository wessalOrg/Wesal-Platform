"use client";

import EventRequestServiceIcon from "@/components/home/event-request/EventRequestServiceIcon";
import { useT } from "@/i18n";
import type {
  EventRequestServiceAnswer,
  EventRequestServiceAnswers,
  EventRequestServiceQuestion,
  EventRequestServiceQuestionKey,
} from "@/types/event-request";

type EventRequestServiceQuestionsProps = {
  questions: EventRequestServiceQuestion[];
  answers: EventRequestServiceAnswers;
  onChange: (key: EventRequestServiceQuestionKey, answer: "yes" | "no") => void;
  onBlur?: () => void;
  invalid?: boolean;
  errorId?: string;
  required?: boolean;
};

export default function EventRequestServiceQuestions({
  questions,
  answers,
  onChange,
  onBlur,
  invalid = false,
  errorId,
  required = true,
}: EventRequestServiceQuestionsProps) {
  const t = useT();

  return (
    <div
      className="event-request-services"
      data-testid="event-request-services"
      aria-labelledby="event-request-services-heading"
      aria-describedby={errorId}
      aria-invalid={invalid || undefined}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
    >
      <p className="sr-only" id="event-request-services-heading">
        {t("home.eventRequest.servicesHeading")}
        {required ? <span aria-hidden="true"> *</span> : null}
      </p>

      <div className="event-request-services-grid">
        {questions.map((question) => (
          <ServiceQuestionCard
            key={question.key}
            question={question}
            answer={answers[question.key]}
            required={required}
            onChange={(answer) => onChange(question.key, answer)}
          />
        ))}
      </div>
    </div>
  );
}

function ServiceQuestionCard({
  question,
  answer,
  required,
  onChange,
}: {
  question: EventRequestServiceQuestion;
  answer: EventRequestServiceAnswer;
  required: boolean;
  onChange: (answer: "yes" | "no") => void;
}) {
  const t = useT();
  const groupId = `event-request-service-${question.key}`;
  const options = ["yes", "no"] as const;
  const selectedIndex = answer === "yes" ? 0 : answer === "no" ? 1 : -1;

  return (
    <article
      className="event-request-service-card"
      data-testid={`event-request-service-${question.key}`}
    >
      <span className="event-request-service-icon" aria-hidden="true">
        <EventRequestServiceIcon serviceKey={question.key} />
      </span>
      <p className="event-request-service-question" id={`${groupId}-label`}>
        {question.label}
      </p>
      <div
        className="event-request-yesno"
        role="radiogroup"
        aria-labelledby={`${groupId}-label`}
        aria-required={required || undefined}
        data-testid={`${groupId}-answers`}
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" &&
              event.key !== "ArrowDown" && event.key !== "ArrowUp") {
            return;
          }
          event.preventDefault();
          const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
          const base = selectedIndex >= 0 ? selectedIndex : 0;
          const nextIndex = forward
            ? (base + 1) % options.length
            : (base - 1 + options.length) % options.length;
          onChange(options[nextIndex]);
        }}
      >
        <YesNoOption
          name={groupId}
          value="yes"
          selected={answer === "yes"}
          tabIndex={answer === "yes" || answer === "unanswered" ? 0 : -1}
          label={t("home.eventRequest.answer.yes")}
          testId={`${groupId}-yes`}
          onSelect={() => onChange("yes")}
        />
        <YesNoOption
          name={groupId}
          value="no"
          selected={answer === "no"}
          tabIndex={answer === "no" ? 0 : -1}
          label={t("home.eventRequest.answer.no")}
          testId={`${groupId}-no`}
          onSelect={() => onChange("no")}
        />
      </div>
    </article>
  );
}

function YesNoOption({
  name,
  value,
  selected,
  tabIndex,
  label,
  testId,
  onSelect,
}: {
  name: string;
  value: "yes" | "no";
  selected: boolean;
  tabIndex: number;
  label: string;
  testId: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      name={name}
      aria-checked={selected}
      tabIndex={tabIndex}
      data-value={value}
      data-testid={testId}
      className={`event-request-yesno-option${selected ? " is-selected" : ""}`}
      onClick={onSelect}
    >
      <span className="event-request-yesno-dot" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
