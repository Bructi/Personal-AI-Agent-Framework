import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMermaidSource } from '../public/mermaidSanitizer.js';

describe('Mermaid Sanitizer', () => {
  it('quotes stadium, diamond, and rectangle node labels containing colons and parentheses', () => {
    const input = [
      'graph TD',
      '  Start([agent.run or resolveApproval]) --> LoadConv[Load Conversation from memoryStore]',
      '  LoadConv --> HasApproved{Resuming with approvedAction?}',
      '  PauseApproval[Pause for Approval & Save pendingApproval] --> ReturnPaused([Return status: approval_required])'
    ].join('\n');

    const sanitized = sanitizeMermaidSource(input);
    assert.match(sanitized, /Start\(\["agent\.run or resolveApproval"\]\)/);
    assert.match(sanitized, /LoadConv\["Load Conversation from memoryStore"\]/);
    assert.match(sanitized, /HasApproved\{"Resuming with approvedAction\?"\}/);
    assert.match(sanitized, /ReturnPaused\(\["Return status: approval_required"\]\)/);
  });

  it('preserves already-quoted labels and directive lines', () => {
    const input = 'flowchart LR\n  A["Already: Quoted"] --> B{"Check?"}';
    assert.equal(sanitizeMermaidSource(input), input);
  });
});
