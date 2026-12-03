import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { parseMarkdown, type Inline } from '@symposi/content';

/**
 * Renders organiser Markdown from the typed tree in packages/content, with templates only.
 * There is no innerHTML and no markup string: organiser text can only ever become text nodes,
 * and links are always absolute https, http, mailto or tel URLs (the parser drops anything else).
 */
@Component({
  selector: 'sym-inline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (node of nodes(); track $index) {
    @switch (node.type) {
      @case ('text') {{{ node.value }}}
      @case ('break') {<br />}
      @case ('code') {<code>{{ node.value }}</code>}
      @case ('strong') {<strong><sym-inline [nodes]="node.children" /></strong>}
      @case ('em') {<em><sym-inline [nodes]="node.children" /></em>}
      @case ('link') {<a [href]="node.href" target="_blank" rel="noopener noreferrer"><sym-inline [nodes]="node.children" /></a>}
    }
  }`,
})
export class InlineComponent {
  readonly nodes = input.required<Inline[]>();
}

@Component({
  selector: 'sym-markdown',
  imports: [InlineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (block of document(); track $index) {
    @switch (block.type) {
      @case ('paragraph') {<p><sym-inline [nodes]="block.children" /></p>}
      @case ('heading') {
        @if (block.level === 3) {<h3><sym-inline [nodes]="block.children" /></h3>} @else {<h4><sym-inline [nodes]="block.children" /></h4>}
      }
      @case ('list') {
        @if (block.ordered) {
          <ol>@for (item of block.items; track $index) {<li><sym-inline [nodes]="item" /></li>}</ol>
        } @else {
          <ul>@for (item of block.items; track $index) {<li><sym-inline [nodes]="item" /></li>}</ul>
        }
      }
    }
  }`,
})
export class MarkdownComponent {
  readonly source = input.required<string>();
  protected readonly document = computed(() => parseMarkdown(this.source()));
}
