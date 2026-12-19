import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, DollarSign, Lock, Sparkles, Target, Users } from 'lucide-react';
import type { BriefFormPayload, Campaign } from '../types';

interface CampaignBriefStepProps {
  campaign: Campaign | null;
  loading: boolean;
  onCreate: (brief: BriefFormPayload) => Promise<void>;
  onUpdateAndGenerate: (id: string, brief: BriefFormPayload) => Promise<void>;
  onNext: () => void;
}

const EVENT_TYPES = ['Webinar', 'Info Session', 'Open House', 'Virtual Workshop', 'Campus Tour'];
const PROGRAMS = [
  'Online MBA',
  'MS Data Science',
  'BS Computer Science',
  'MS Cybersecurity',
  'Master of Public Health',
  'MS Artificial Intelligence',
];

export function CampaignBriefStep({
  campaign,
  loading,
  onCreate,
  onUpdateAndGenerate,
  onNext,
}: CampaignBriefStepProps) {
  const isLocked = campaign?.status === 'LAUNCHED';

  const [eventType, setEventType] = useState(campaign?.eventType ?? 'Webinar');
  const [program, setProgram] = useState(campaign?.program ?? 'Online MBA');
  const [title, setTitle] = useState(campaign?.title ?? '');
  const [eventDate, setEventDate] = useState(campaign?.eventDate ?? '2027-01-14T18:00');
  const [audience, setAudience] = useState(
    campaign?.audience ?? 'Working professionals with 3+ years experience exploring flexible graduate degrees'
  );
  const [registrationGoal, setRegistrationGoal] = useState(campaign?.registrationGoal ?? 140);
  const [paidBudget, setPaidBudget] = useState(campaign?.paidBudget ?? 4000);

  useEffect(() => {
    if (campaign) {
      setEventType(campaign.eventType);
      setProgram(campaign.program);
      setTitle(campaign.title);
      setEventDate(campaign.eventDate);
      setAudience(campaign.audience);
      setRegistrationGoal(campaign.registrationGoal);
      setPaidBudget(campaign.paidBudget);
    } else {
      setEventType('Webinar');
      setProgram('Online MBA');
      setTitle('');
      setEventDate('2027-01-14T18:00');
      setAudience('Working professionals with 3+ years experience exploring flexible graduate degrees');
      setRegistrationGoal(140);
      setPaidBudget(4000);
    }
  }, [campaign]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: BriefFormPayload = {
      eventType,
      program,
      title: title.trim() || `${program} Live ${eventType}`,
      eventDate,
      audience: audience.trim(),
      registrationGoal: Number(registrationGoal) || 100,
      paidBudget: Number(paidBudget) || 0,
    };

    if (campaign) {
      await onUpdateAndGenerate(campaign.id, payload);
    } else {
      await onCreate(payload);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 style={{ fontSize: 19 }}>
            {campaign ? '1. Event Brief' : 'Create a New Event Brief'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
            Tell EDMO 360 about your Connected University admissions event to generate channel recommendations.
          </p>
        </div>
        {isLocked && (
          <span className="badge badge-success">
            <Lock size={11} /> Launched · Read-Only
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="card-body" style={{ display: 'grid', gap: 18 }}>
        {isLocked && (
          <div className="alert alert-info">
            <Lock size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>This campaign is already live and locked for audit integrity. Create a new brief to plan another event.</span>
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="eventType">Event Type</label>
            <select
              id="eventType"
              className="select"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              disabled={isLocked}
              required
            >
              {EVENT_TYPES.map((et) => (
                <option key={et} value={et}>{et}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="program">Academic Program</label>
            <input
              id="program"
              list="program-options"
              className="input"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              placeholder="e.g., Online MBA"
              disabled={isLocked}
              required
            />
            <datalist id="program-options">
              {PROGRAMS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="title">Event Title</label>
            <input
              id="title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Online MBA Spring Cohort Info Webinar"
              disabled={isLocked}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="eventDate">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Calendar size={13} /> Date & Time
              </span>
            </label>
            <input
              id="eventDate"
              type="datetime-local"
              className="input"
              value={eventDate.slice(0, 16)}
              onChange={(e) => setEventDate(e.target.value)}
              disabled={isLocked}
              required
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="audience">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Users size={13} /> Target Audience
            </span>
          </label>
          <textarea
            id="audience"
            className="textarea"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            placeholder="Describe who you want to reach (career stage, background, location...)"
            disabled={isLocked}
            required
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="registrationGoal">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Target size={13} /> Registration Goal
              </span>
            </label>
            <input
              id="registrationGoal"
              type="number"
              min={1}
              max={100000}
              className="input tabular"
              value={registrationGoal}
              onChange={(e) => setRegistrationGoal(Number(e.target.value))}
              disabled={isLocked}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="paidBudget">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <DollarSign size={13} /> Paid Budget (USD)
              </span>
            </label>
            <input
              id="paidBudget"
              type="number"
              min={0}
              step={50}
              max={1000000}
              className="input tabular"
              value={paidBudget}
              onChange={(e) => setPaidBudget(Number(e.target.value))}
              disabled={isLocked}
              required
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          {campaign && campaign.recommendations.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={onNext}>
              View Existing Recommendations
              <ArrowRight size={14} />
            </button>
          )}
          {!isLocked && (
            <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
              <Sparkles size={15} />
              {loading
                ? 'Generating Plan...'
                : campaign
                ? 'Save Brief & Regenerate Recommendations'
                : 'Save Brief & Generate Recommendations'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
