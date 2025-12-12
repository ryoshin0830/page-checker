'use client';

interface Step {
  number: number;
  label: string;
  completed: boolean;
  active: boolean;
}

interface StepIndicatorProps {
  steps: Step[];
}

export default function StepIndicator({ steps }: StepIndicatorProps) {
  return (
    <div className="flex items-center gap-2 mb-6" role="navigation" aria-label="進捗ステップ">
      {steps.map((step, index) => (
        <div key={step.number} className="flex items-center">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-200 ${
              step.completed
                ? 'bg-emerald-500 text-white shadow-sm'
                : step.active
                ? 'bg-indigo-600 text-white ring-4 ring-indigo-100 shadow-sm'
                : 'bg-gray-100 text-gray-400'
            }`}
            aria-current={step.active ? 'step' : undefined}
          >
            {step.completed ? (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              step.number
            )}
          </div>
          <span
            className={`ml-2 text-sm font-medium hidden sm:inline ${
              step.completed
                ? 'text-emerald-600'
                : step.active
                ? 'text-indigo-600'
                : 'text-gray-400'
            }`}
          >
            {step.label}
          </span>
          {index < steps.length - 1 && (
            <div
              className={`w-8 sm:w-12 h-0.5 mx-2 transition-colors ${
                step.completed ? 'bg-emerald-300' : 'bg-gray-200'
              }`}
            />
          )}
        </div>
      ))}
    </div>
  );
}
