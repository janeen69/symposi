# rich-text Specification

## Purpose

Defines the limited Markdown that organisers may write in FAQ answers, venue notes and page bodies, and how it is turned into a safe tree that apps render, so that organiser text can never inject markup, scripts or dangerous links.

## Requirements

### Requirement: A small Markdown subset is supported
The system SHALL parse paragraphs, hard line breaks, `**bold**`, `*italic*`, `` `code` ``, unordered lists (`-` or `*`), ordered lists (`1.`), headings written as `###` or `####`, and links written as `[text](url)` into a tree of typed nodes, and SHALL show any other Markdown as literal text.

#### Scenario: Supported constructs
- **WHEN** text uses each supported construct
- **THEN** the tree contains the matching paragraph, break, strong, emphasis, code, list, heading and link nodes

#### Scenario: Unsupported Markdown stays literal
- **WHEN** text contains a table, a block quote, a `#` or `##` heading, a horizontal rule or nested list indentation
- **THEN** it appears as plain text and no corresponding node is created

#### Scenario: Unclosed markers are text
- **WHEN** text contains `**not closed` or a lone `*`
- **THEN** the characters appear literally

### Requirement: Markup is never produced from organiser text
The system SHALL treat raw HTML, HTML entities and script content in organiser text as ordinary characters, SHALL NOT output HTML from the parser, and SHALL give apps a tree to render with templates rather than as a markup string.

#### Scenario: HTML stays text
- **WHEN** text contains `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>` or `<b>x</b>`
- **THEN** the tree holds those characters in text nodes and no element other than the supported nodes exists

#### Scenario: Entities are not decoded
- **WHEN** text contains `&lt;b&gt;` or `&#60;script&#62;`
- **THEN** the text node holds exactly those characters

#### Scenario: Attribute injection through text
- **WHEN** link text or code text contains quotes, angle brackets or `onerror=`
- **THEN** it stays inside a text node and cannot create an attribute or element

### Requirement: Only safe absolute links become links
The system SHALL turn a link into a link node only when its address is an absolute `https`, `http`, `mailto` or `tel` URL, and SHALL render every other address, including `javascript:`, `data:`, `vbscript:`, relative and protocol-relative addresses and any obfuscated form, as plain text.

#### Scenario: Allowed schemes
- **WHEN** a link uses `https://example.org/a`, `http://example.org`, `mailto:team@example.org` or `tel:+441234567890`
- **THEN** a link node is produced with that address

#### Scenario: Dangerous schemes
- **WHEN** a link uses `javascript:alert(1)`, `data:text/html,x` or `vbscript:x`
- **THEN** no link node is produced and the text is shown literally

#### Scenario: Obfuscated schemes
- **WHEN** a link uses `JaVaScRiPt:`, `java\tscript:`, a control character before the scheme, or `&#106;avascript:`
- **THEN** no link node is produced

#### Scenario: Addresses are matched strictly
- **WHEN** an otherwise allowed address has spaces, control characters, quotes or angle brackets around or inside it
- **THEN** no link node is produced and the text is shown literally

#### Scenario: Relative and protocol-relative addresses
- **WHEN** a link uses `/other-page`, `../x`, `#top` or `//evil.example`
- **THEN** no link node is produced

#### Scenario: Link nodes are marked external
- **WHEN** a link node is produced
- **THEN** it is marked so apps open it with `noopener noreferrer`

### Requirement: Images are not supported
The system SHALL NOT produce image nodes, and SHALL show `![alt](url)` as literal text.

#### Scenario: Image syntax
- **WHEN** text contains `![map](https://example.org/map.png)`
- **THEN** no image node is produced and no request to that address can result from rendering

### Requirement: Parsing never fails and is bounded
The system SHALL return a tree for any input without throwing, SHALL finish in time roughly proportional to the input length even for pathological input such as thousands of unmatched markers, and SHALL limit nesting to the node kinds the subset defines.

#### Scenario: Empty and whitespace input
- **WHEN** the input is empty or only whitespace
- **THEN** an empty tree is returned

#### Scenario: Pathological input
- **WHEN** the input is 10000 repeated `*`, `[`, `(` or backtick characters
- **THEN** a tree is returned quickly and no error is raised

#### Scenario: Maximum length
- **WHEN** the input is the maximum allowed length of mixed constructs
- **THEN** a tree is returned and its size is bounded by the input

### Requirement: Text can be projected without markup
The system SHALL provide the plain text of a tree, with no markers and no link addresses, for previews and search, and SHALL provide an escaped string rendering for contexts that cannot use templates.

#### Scenario: Plain text projection
- **WHEN** a tree containing bold, a list and a link is projected to plain text
- **THEN** the result holds the words only, one list item per line, without `**`, bullets syntax or the address

#### Scenario: Escaped string rendering
- **WHEN** a tree is rendered to a string
- **THEN** `<`, `>`, `&` and quotes in text are escaped and links carry `rel="noopener noreferrer nofollow"`

### Requirement: Source text is validated when saved
The system SHALL reject Markdown source that exceeds the field's limit or contains control characters other than tab, line feed and carriage return, and SHALL accept HTML-looking text because it is rendered literally.

#### Scenario: Control characters rejected
- **WHEN** source contains `\u0000` or `\u001b`
- **THEN** validation fails with the reason `control_chars`

#### Scenario: Too long
- **WHEN** source exceeds its limit counted in characters
- **THEN** validation fails with the reason `too_long`

#### Scenario: HTML-looking text accepted
- **WHEN** source contains `<b>bold</b>`
- **THEN** validation passes and it will render as literal text
