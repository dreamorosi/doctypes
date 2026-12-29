import { relative } from 'node:path';
import {
  type ClassDeclaration,
  type ConstructorDeclaration,
  type Declaration,
  type FunctionDeclaration,
  type FunctionTypeNode,
  type HeritageClause,
  isArrowFunction,
  isBlock,
  isClassDeclaration,
  isConstructorDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isIndexSignatureDeclaration,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNamedImports,
  isParenthesizedTypeNode,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  type MethodDeclaration,
  type MethodSignatureDeclaration,
  type Node,
  type ParameterDeclaration,
  type SourceFile,
  SyntaxKind,
  type TypeNode,
} from 'typescript/ast';
import {
  type Checker,
  SymbolFlags,
  type Symbol as TsSymbol,
  type Type,
  TypeFormatFlags,
} from 'typescript/sync';
import { parseComment } from './comment.ts';
import type {
  Callable,
  Comment,
  Diagnostic,
  InheritedMembers,
  Member,
  Parameter,
  SourceLocation,
  SymbolDoc,
  TypePart,
} from './model.ts';
import type { Project } from './project.ts';
import { collapse, dedent, stripComments } from './text.ts';

type FunctionLike =
  | ConstructorDeclaration
  | FunctionDeclaration
  | FunctionTypeNode
  | MethodDeclaration
  | MethodSignatureDeclaration;

const MODIFIERS = new Map<SyntaxKind, string>([
  [SyntaxKind.AbstractKeyword, 'abstract'],
  [SyntaxKind.ProtectedKeyword, 'protected'],
  [SyntaxKind.ReadonlyKeyword, 'readonly'],
  [SyntaxKind.StaticKeyword, 'static'],
]);

const PRIMITIVE_LITERAL = /^(?:'[^']*'|"[^"]*"|-?\d+(?:\.\d+)?|true|false)$/;

const keyOf = (symbol: TsSymbol): string => {
  const [declaration] = symbol.declarations;
  return declaration
    ? `${declaration.path}#${declaration.index}`
    : `symbol#${symbol.id}`;
};

const nameText = (node: { name?: Node | undefined }): string =>
  node.name?.getText().replace(/^(['"])(.*)\1$/, '$2') ?? '';

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  node.getModifiers()?.some((modifier) => modifier.kind === kind) ?? false;

const isPrivate = (node: Node & { name?: Node | undefined }): boolean =>
  hasModifier(node, SyntaxKind.PrivateKeyword) ||
  node.name?.kind === SyntaxKind.PrivateIdentifier;

const modifiersOf = (node: Node): string[] =>
  (node.getModifiers() ?? []).flatMap(
    (modifier) => MODIFIERS.get(modifier.kind) ?? [],
  );

class Extractor {
  readonly #checker: Checker;
  readonly #root: string;
  readonly #report: (diagnostic: Diagnostic) => void;
  readonly #aliases = new Map<string, Map<string, string>>();
  readonly #comments = new Map<string, Comment | undefined>();
  /** Keys of exported symbols, which get their own section. */
  readonly #exported: Set<string>;

  constructor(
    { program, root }: Project,
    exported: Set<string>,
    report: (diagnostic: Diagnostic) => void,
  ) {
    this.#checker = program.getProject().checker;
    this.#root = root;
    this.#exported = exported;
    this.#report = report;
  }

  location(node: Node, position = node.getStart()): SourceLocation {
    const file = node.getSourceFile();
    return {
      file: relative(this.#root, file.fileName).replaceAll('\\', '/'),
      line: file.getLineAndCharacterOfPosition(position).line + 1,
    };
  }

  /** Reads the doc comment closest to a declaration. */
  comment(node: Node): Comment | undefined {
    // The comment of `const x = ...` belongs to the statement around it.
    const host = isVariableDeclaration(node) ? node.parent.parent : node;
    const block = host.jsDoc?.at(-1);
    if (!block) return undefined;
    const file = node.getSourceFile();
    const id = `${file.fileName}:${block.pos}`;
    if (!this.#comments.has(id)) {
      this.#comments.set(
        id,
        parseComment(
          this.resolveAliases(
            file,
            file.text.slice(block.pos, block.end).trim(),
          ),
          this.location(node, block.pos),
          this.#report,
        ),
      );
    }
    return this.#comments.get(id);
  }

  /** Links may use the name a symbol was imported as, which readers never see. */
  resolveAliases(file: SourceFile, comment: string): string {
    if (!comment.includes('{@link')) return comment;
    let aliases = this.#aliases.get(file.fileName);
    if (!aliases) {
      aliases = new Map();
      for (const statement of file.statements) {
        if (!isImportDeclaration(statement)) continue;
        const bindings = statement.importClause?.namedBindings;
        if (!bindings || !isNamedImports(bindings)) continue;
        for (const { name, propertyName } of bindings.elements) {
          if (propertyName) aliases.set(name.getText(), propertyName.getText());
        }
      }
      this.#aliases.set(file.fileName, aliases);
    }
    const names = aliases;
    return comment.replace(
      /(\{@link(?:code|plain)?\s+)([\w$]+)/g,
      (_match, tag: string, name: string) => tag + (names.get(name) ?? name),
    );
  }

  code(node: Node, start: number, end: number): string {
    const { text } = node.getSourceFile();
    return dedent(stripComments(text.slice(start, end)), this.indentOf(node));
  }

  /** Code of a declaration, leaving out how its functions work. */
  codeWithoutBodies(node: Node): string {
    const bodies: Node[] = [];
    const visit = (child: Node): void => {
      if (isBlock(child)) bodies.push(child);
      else child.forEachChild(visit);
    };
    visit(node);
    const { text } = node.getSourceFile();
    let source = '';
    let position = node.getStart();
    for (const body of bodies) {
      source += `${text.slice(position, body.getStart())}{ ... }`;
      position = body.getEnd();
    }
    source += text.slice(position, node.getEnd());
    return dedent(stripComments(source), this.indentOf(node));
  }

  indentOf(node: Node): number {
    const { text } = node.getSourceFile();
    return text.slice(text.lastIndexOf('\n', node.getStart()) + 1).search(/\S/);
  }

  /** Renders a written type, keeping references so they can become links. */
  typeParts(
    node: Node,
    start = node.getStart(),
    end = node.getEnd(),
  ): TypePart[] {
    const names: Node[] = [];
    const visit = (child: Node): void => {
      if (
        isIdentifier(child) &&
        child.getStart() >= start &&
        child.getEnd() <= end &&
        (child.parent.kind === SyntaxKind.TypeReference ||
          child.parent.kind === SyntaxKind.TypeQuery ||
          child.parent.kind === SyntaxKind.ExpressionWithTypeArguments)
      ) {
        names.push(child);
      }
      child.forEachChild(visit);
    };
    visit(node);

    const symbols =
      names.length > 0 ? this.#checker.getSymbolAtLocation(names) : [];
    const text = node.getSourceFile().text;
    const parts: TypePart[] = [];
    const addText = (from: number, to: number) => {
      const plain = collapse(stripComments(text.slice(from, to)));
      if (plain) parts.push(plain);
    };
    let position = start;
    for (const [index, name] of names.entries()) {
      addText(position, name.getStart());
      const symbol = symbols[index];
      if (symbol) {
        // Show the exported name instead of a local import alias.
        const target = this.resolve(symbol);
        const isRenamed = target !== symbol && target.name !== 'default';
        parts.push({
          text: isRenamed ? target.name : name.getText(),
          ref: keyOf(target),
        });
      } else {
        parts.push(name.getText());
      }
      position = name.getEnd();
    }
    addText(position, end);
    if (typeof parts[0] === 'string') parts[0] = parts[0].replace(/^\|\s*/, '');
    return parts;
  }

  resolve(symbol: TsSymbol): TsSymbol {
    return symbol.flags & SymbolFlags.Alias
      ? this.#checker.getAliasedSymbol(symbol)
      : symbol;
  }

  inferred(node: Node): TypePart[] {
    return [this.typeText(this.#checker.getTypeAtLocation(node), node)];
  }

  typeText(type: Type, node: Node): string {
    return this.#checker.typeToString(
      type,
      node,
      TypeFormatFlags.NoTruncation |
        TypeFormatFlags.UseAliasDefinedOutsideCurrentScope |
        TypeFormatFlags.UseSingleQuotesForStringLiteralType,
    );
  }

  parameter(
    node: ParameterDeclaration,
    index: number,
    comment: Comment | undefined,
  ): Parameter {
    const rest = node.dotDotDotToken ? '...' : '';
    // A destructured parameter has no name, so use the documented one.
    const documented = Object.keys(comment?.params ?? {}).filter(
      (name) => !name.includes('.'),
    )[index];
    const name = isIdentifier(node.name)
      ? node.name.getText()
      : (documented ?? 'options');
    return {
      name: `${rest}${name}`,
      type: node.type ? this.typeParts(node.type) : this.inferred(node),
      optional:
        node.questionToken !== undefined || node.initializer !== undefined,
      ...(node.initializer && {
        default: this.code(
          node,
          node.initializer.getStart(),
          node.initializer.getEnd(),
        ),
      }),
    };
  }

  returnType(node: FunctionLike): TypePart[] {
    if (node.type) return this.typeParts(node.type);
    if (isConstructorDeclaration(node)) return [];
    const signature = this.#checker.getSignatureFromDeclaration(node);
    return [
      this.typeText(this.#checker.getReturnTypeOfSignature(signature), node),
    ];
  }

  /** Describes a function. `declarations` are its overloads. */
  callable(
    name: string,
    declarations: FunctionLike[],
    codeOf: (node: FunctionLike) => string,
    comment?: Comment,
  ): Callable {
    const [first] = declarations;
    if (!first) throw new Error(`No declaration found for ${name}`);
    const documented =
      comment ??
      declarations
        .map((node) => this.comment(node))
        .find((candidate) => candidate !== undefined);
    // The last overload is usually the most general.
    const main = declarations.at(-1) ?? first;
    const parameters = main.parameters.map((node, index) =>
      this.parameter(node, index, documented),
    );
    if (documented) {
      const known = new Set(
        declarations.flatMap((node) =>
          node.parameters.map((parameter, index) =>
            this.parameter(parameter, index, documented).name.replace(
              '...',
              '',
            ),
          ),
        ),
      );
      for (const param of Object.keys(documented.params)) {
        if (!known.has(param.split('.')[0] ?? '')) {
          this.#report({
            code: 'unknown-param',
            message: `@param ${param} doesn't match a parameter of ${name}`,
            location: documented.location,
          });
        }
      }
    }
    return {
      name,
      signatures: declarations.map(codeOf),
      parameters,
      returns: this.returnType(main),
      ...(documented && { comment: documented }),
      modifiers: modifiersOf(first),
      source: this.location(first),
    };
  }

  /** Where a function's type parameters, parameters and return type are written. */
  signatureRange(node: FunctionLike): [start: number, end: number] {
    const { text } = node.getSourceFile();
    const firstTypeParameter = node.typeParameters?.[0];
    const firstParameter = node.parameters[0];
    const name = 'name' in node ? node.name : undefined;
    const open = firstParameter
      ? text.lastIndexOf('(', firstParameter.getStart())
      : text.indexOf(
          '(',
          node.typeParameters?.at(-1)?.getEnd() ??
            name?.getEnd() ??
            node.getStart(),
        );
    return [
      firstTypeParameter
        ? text.lastIndexOf('<', firstTypeParameter.getStart())
        : open,
      node.type?.getEnd() ??
        text.indexOf(')', node.parameters.at(-1)?.getEnd() ?? open) + 1,
    ];
  }

  /** Code of a function without its body, with an inferred return type if needed. */
  functionCode(name: string, node: FunctionLike): string {
    const returns =
      node.type || isConstructorDeclaration(node)
        ? ''
        : `: ${this.returnType(node).join('')}`;
    return `${name}${this.code(node, ...this.signatureRange(node))}${returns}`;
  }

  /** Falls back to the comment of the same member on a base class or interface. */
  inheritedComment(owner: ClassDeclaration, name: string): Comment | undefined {
    for (const clause of owner.heritageClauses ?? []) {
      for (const heritage of clause.types) {
        const base = this.#checker.getTypeAtLocation(heritage);
        const [declaration] =
          this.#checker.getPropertyOfType(base, name)?.declarations ?? [];
        const node = declaration?.resolve();
        const comment = node && this.comment(node);
        if (comment) return comment;
      }
    }
    return undefined;
  }

  member(node: Node, documented: Record<string, string> = {}): Member[] {
    if (isIndexSignatureDeclaration(node)) {
      const [key] = node.parameters;
      return [
        {
          name: `[${key?.getText()}]`,
          type: node.type ? this.typeParts(node.type) : ['any'],
          optional: false,
          modifiers: modifiersOf(node),
          children: [],
          ...this.withComment(node),
        },
      ];
    }
    if (isMethodSignatureDeclaration(node)) {
      return [
        {
          name: `${nameText(node)}()`,
          type: this.typeParts(node, ...this.signatureRange(node)),
          optional: node.postfixToken !== undefined,
          modifiers: [],
          children: [],
          ...this.withComment(node),
        },
      ];
    }
    if (!isPropertySignatureDeclaration(node) && !isPropertyDeclaration(node)) {
      return [];
    }
    const name = nameText(node);
    const comment = this.comment(node);
    if (comment?.hidden) return [];
    const nested =
      node.type && isTypeLiteralNode(node.type) ? node.type : undefined;
    const fallback = documented[name];
    return [
      {
        name,
        type: nested
          ? ['object']
          : node.type
            ? this.typeParts(node.type)
            : this.inferred(node),
        optional: node.postfixToken?.kind === SyntaxKind.QuestionToken,
        modifiers: modifiersOf(node),
        children: nested?.members.flatMap((child) => this.member(child)) ?? [],
        ...(comment
          ? { comment }
          : fallback !== undefined && {
              comment: parseComment(`/** ${fallback} */`, this.location(node)),
            }),
      },
    ];
  }

  withComment(node: Node): { comment?: Comment } {
    const comment = this.comment(node);
    return comment ? { comment } : {};
  }

  /**
   * Collects the members of an object type written as literals, intersections
   * and unions. Unexported types are expanded, because readers can't look them
   * up elsewhere. Returns `undefined` if some part isn't an object type.
   */
  objectMembers(
    node: TypeNode,
    documented: Record<string, string>,
    seen = new Set<string>(),
  ): Member[] | undefined {
    if (isParenthesizedTypeNode(node)) {
      return this.objectMembers(node.type, documented, seen);
    }
    if (isTypeLiteralNode(node)) {
      return node.members.flatMap((member) => this.member(member, documented));
    }
    if (isTypeReferenceNode(node) && !node.typeArguments) {
      const symbol = this.#checker.getSymbolAtLocation(node.typeName);
      const target = symbol && this.resolve(symbol);
      if (!target) return undefined;
      const key = keyOf(target);
      if (seen.has(key) || this.#exported.has(key)) return undefined;
      const declaration = target.declarations[0]?.resolve();
      if (!declaration || declaration.getSourceFile().isDeclarationFile) {
        return undefined;
      }
      const inner = new Set(seen).add(key);
      if (isTypeAliasDeclaration(declaration)) {
        return this.objectMembers(declaration.type, documented, inner);
      }
      if (isInterfaceDeclaration(declaration)) {
        return declaration.members.flatMap((member) =>
          this.member(member, documented),
        );
      }
      return undefined;
    }
    const isUnion = isUnionTypeNode(node);
    if (!isUnion && !isIntersectionTypeNode(node)) return undefined;

    const branches = node.types.map((type) =>
      this.objectMembers(type, documented, seen),
    );
    // Exported parts of an intersection are linked from the definition instead.
    if (isUnion && branches.some((branch) => !branch)) return undefined;
    const known = branches.filter((branch) => branch !== undefined);
    if (known.length === 0) return undefined;
    const merged = new Map<string, Member>();
    for (const member of known.flat()) {
      const existing = merged.get(member.name);
      // `never` marks an option as unavailable in one alternative.
      if (!existing || existing.type.join('') === 'never') {
        merged.set(member.name, member);
      }
    }
    if (!isUnion) return [...merged.values()];
    return [...merged.values()].map((member) => ({
      ...member,
      optional: known.some((branch) => {
        const match = branch.find(({ name }) => name === member.name);
        return !match || match.optional || match.type.join('') === 'never';
      }),
    }));
  }

  heritage(
    clauses: readonly HeritageClause[] | undefined,
    token: SyntaxKind,
  ): TypePart[][] {
    return (clauses ?? [])
      .filter((clause) => clause.token === token)
      .flatMap((clause) => clause.types.map((type) => this.typeParts(type)));
  }

  classDoc(node: ClassDeclaration): Partial<SymbolDoc> {
    const name = nameText(node);
    const members = new Map<string, Member>();
    const methods = new Map<string, MethodDeclaration[]>();
    const constructors: ConstructorDeclaration[] = [];

    for (const child of node.members) {
      if (isPrivate(child)) continue;
      if (isConstructorDeclaration(child)) {
        constructors.push(child);
      } else if (isMethodDeclaration(child)) {
        const key = `${hasModifier(child, SyntaxKind.StaticKeyword)}:${nameText(child)}`;
        methods.set(key, [...(methods.get(key) ?? []), child]);
      } else if (
        isGetAccessorDeclaration(child) ||
        isSetAccessorDeclaration(child)
      ) {
        const memberName = nameText(child);
        const comment =
          this.comment(child) ?? this.inheritedComment(node, memberName);
        const existing = members.get(memberName);
        if (comment?.hidden) continue;
        if (existing) {
          existing.modifiers = existing.modifiers.filter(
            (modifier) => modifier !== 'readonly',
          );
          existing.comment ??= comment;
          continue;
        }
        const written = isGetAccessorDeclaration(child)
          ? child.type
          : child.parameters[0]?.type;
        members.set(memberName, {
          name: memberName,
          type: written ? this.typeParts(written) : this.inferred(child),
          optional: false,
          modifiers: [
            ...modifiersOf(child),
            ...(isGetAccessorDeclaration(child) ? ['readonly'] : []),
          ],
          children: [],
          ...(comment && { comment }),
        });
      } else {
        for (const member of this.member(child)) {
          member.comment ??= this.inheritedComment(node, member.name);
          members.set(member.name, member);
        }
      }
    }

    const withoutImplementation = <T extends { body?: Node | undefined }>(
      overloads: T[],
    ): T[] =>
      overloads.length > 1 ? overloads.filter(({ body }) => !body) : overloads;

    const result: Partial<SymbolDoc> = {
      extends: this.heritage(node.heritageClauses, SyntaxKind.ExtendsKeyword),
      implements: this.heritage(
        node.heritageClauses,
        SyntaxKind.ImplementsKeyword,
      ),
      code: this.code(
        node,
        node.getStart(),
        node
          .getSourceFile()
          .text.lastIndexOf(
            '{',
            node.members[0]?.getFullStart() ?? node.getEnd(),
          ),
      ).replace(/^(?:@[\s\S]*?\n)?(?:export\s+)?/, ''),
      members: [...members.values()],
      methods: [...methods.values()].flatMap((all) => {
        const overloads = withoutImplementation(all);
        const methodName = nameText(all[0] ?? {});
        const method = this.callable(
          methodName,
          overloads,
          (child) => this.functionCode(methodName, child),
          overloads
            .map((child) => this.comment(child))
            .find((comment) => comment !== undefined) ??
            this.inheritedComment(node, methodName),
        );
        return method.comment?.hidden ? [] : [method];
      }),
      inherited: this.inheritedMembers(
        node,
        new Set([
          ...members.keys(),
          ...[...methods.values()].map(([first]) => nameText(first ?? {})),
        ]),
      ),
    };
    const publicConstructors = withoutImplementation(constructors);
    if (publicConstructors.length > 0) {
      const callable = this.callable(name, publicConstructors, (child) =>
        this.functionCode(`new ${name}`, child),
      );
      if (!callable.comment?.hidden) result.callable = callable;
    }
    return result;
  }

  inheritedMembers(
    node: ClassDeclaration,
    own: Set<string>,
  ): InheritedMembers[] {
    const heritage = node.heritageClauses
      ?.find(({ token }) => token === SyntaxKind.ExtendsKeyword)
      ?.types.at(0);
    if (!heritage) return [];
    const groups = new Map<string, InheritedMembers>();
    const base = this.#checker.getTypeAtLocation(heritage);
    for (const property of this.#checker.getPropertiesOfType(base)) {
      const declaration = property.declarations[0]?.resolve();
      const parent = declaration?.parent;
      if (
        !declaration ||
        !parent ||
        own.has(property.name) ||
        !isClassDeclaration(parent) ||
        parent.getSourceFile().isDeclarationFile ||
        isPrivate(declaration) ||
        this.comment(declaration)?.hidden
      ) {
        continue;
      }
      const from = nameText(parent);
      const symbol =
        parent.name && this.#checker.getSymbolAtLocation(parent.name);
      const group = groups.get(from) ?? {
        from: symbol ? { text: from, ref: keyOf(symbol) } : from,
        members: [],
      };
      group.members.push({
        name: isMethodDeclaration(declaration)
          ? `${property.name}()`
          : property.name,
        modifiers: modifiersOf(declaration),
      });
      groups.set(from, group);
    }
    return [...groups.values()];
  }

  symbol(
    name: string,
    symbol: TsSymbol,
    packageName: string,
    importPaths: string[],
  ): SymbolDoc | undefined {
    const declarations = symbol.declarations
      .map((handle) => handle.resolve())
      .filter((node): node is Declaration => node !== undefined);
    const [first] = declarations;
    if (!first || first.getSourceFile().isDeclarationFile) return undefined;

    const comment = declarations
      .map((node) => this.comment(node))
      .find((candidate) => candidate !== undefined);
    if (comment?.hidden) return undefined;

    const doc: SymbolDoc = {
      key: keyOf(symbol),
      name,
      kind: 'variable',
      packageName,
      importPaths,
      source: this.location(first),
      ...(comment && { comment }),
      code: '',
      extends: [],
      implements: [],
      members: [],
      methods: [],
      inherited: [],
    };

    if (isClassDeclaration(first)) {
      return Object.assign(doc, { kind: 'class' }, this.classDoc(first));
    }
    if (isFunctionDeclaration(first)) {
      const functions = declarations.filter(isFunctionDeclaration);
      const overloads =
        functions.length > 1
          ? functions.filter(({ body }) => !body)
          : functions;
      doc.kind = 'function';
      doc.callable = this.callable(
        name,
        overloads,
        (node) => this.functionCode(name, node),
        comment,
      );
      return doc;
    }
    if (isInterfaceDeclaration(first)) {
      const interfaces = declarations.filter(isInterfaceDeclaration);
      doc.kind = 'interface';
      doc.extends = interfaces.flatMap((node) =>
        this.heritage(node.heritageClauses, SyntaxKind.ExtendsKeyword),
      );
      const members = interfaces.flatMap((node) => [...node.members]);
      doc.members = members
        .filter((member) => !isMethodSignatureDeclaration(member))
        .flatMap((member) => this.member(member, comment?.properties));
      const methods = Map.groupBy(
        members.filter(isMethodSignatureDeclaration),
        nameText,
      );
      doc.methods = [...methods].flatMap(([methodName, overloads]) => {
        const method = this.callable(methodName, overloads, (node) =>
          this.functionCode(methodName, node),
        );
        return method.comment?.hidden ? [] : [method];
      });
      doc.code =
        doc.members.length + doc.methods.length > 0
          ? ''
          : this.code(first, first.getStart(), first.getEnd());
      return doc;
    }
    if (isTypeAliasDeclaration(first)) {
      doc.kind = 'type';
      doc.members =
        this.objectMembers(first.type, comment?.properties ?? {}) ?? [];
      if (!isTypeLiteralNode(first.type) || doc.members.length === 0) {
        doc.code = this.code(first, first.getStart(), first.getEnd()).replace(
          /^export\s+/,
          '',
        );
        const resolved = this.literalValues(first);
        if (resolved) doc.resolved = resolved;
      }
      if (isFunctionTypeNode(first.type)) {
        const code = doc.code;
        doc.callable = this.callable(name, [first.type], () => code, comment);
        doc.code = '';
      }
      return doc;
    }
    if (isEnumDeclaration(first)) {
      doc.kind = 'enum';
      doc.code = this.code(first, first.getStart(), first.getEnd());
      return doc;
    }
    if (!isVariableDeclaration(first)) return undefined;

    const { initializer, type } = first;
    if (
      initializer &&
      (isArrowFunction(initializer) || isFunctionExpression(initializer)) &&
      !type
    ) {
      const node = initializer as unknown as FunctionDeclaration;
      doc.kind = 'function';
      doc.callable = this.callable(
        name,
        [node],
        () => this.functionCode(name, node),
        comment,
      );
      doc.callable.modifiers = [];
      return doc;
    }
    doc.code = `const ${
      type
        ? this.code(first, first.getStart(), type.getEnd())
        : this.codeWithoutBodies(first)
    };`;
    return doc;
  }

  /** Lists the values of an alias that computes a union of literals. */
  literalValues(node: Node & { type: TypeNode }): string | undefined {
    const type = this.#checker.getTypeAtLocation(node.type);
    if (!type.isUnionType()) return undefined;
    const values = type
      .getTypes()
      .map((member) => this.typeText(member, node.type));
    if (!values.every((value) => PRIMITIVE_LITERAL.test(value))) {
      return undefined;
    }
    const written = node.type.getText();
    return values.every((value) => written.includes(value))
      ? undefined
      : values.join(' | ');
  }
}

/** Reads the exported symbols of the given packages. */
export const extract = (
  project: Project,
  packageNames: Set<string>,
  report: (diagnostic: Diagnostic) => void,
): SymbolDoc[] => {
  const { program, packages } = project;
  const { checker } = program.getProject();
  const exported = new Map<
    string,
    {
      name: string;
      symbol: TsSymbol;
      packageName: string;
      importPaths: string[];
    }
  >();
  for (const { name: packageName, entryPoints } of packages.values()) {
    if (!packageNames.has(packageName)) continue;
    for (const { file, importPath } of entryPoints.values()) {
      const module = checker.getSymbolAtLocation(
        program.getSourceFile(file) as Node,
      );
      if (!module) continue;
      for (const entry of checker.getExportsOfModule(module)) {
        const symbol =
          entry.flags & SymbolFlags.Alias
            ? checker.getAliasedSymbol(entry)
            : entry;
        const id = `${packageName}:${entry.name}:${keyOf(symbol)}`;
        const known = exported.get(id);
        if (known) {
          known.importPaths.push(importPath);
        } else {
          exported.set(id, {
            name: entry.name,
            symbol,
            packageName,
            importPaths: [importPath],
          });
        }
      }
    }
  }
  const keys = new Set(
    [...exported.values()].map(({ symbol }) => keyOf(symbol)),
  );
  const extractor = new Extractor(project, keys, report);
  return [...exported.values()].flatMap(
    ({ name, symbol, packageName, importPaths }) =>
      extractor.symbol(name, symbol, packageName, importPaths) ?? [],
  );
};
