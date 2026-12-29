/** Une valeur saisie que le champ n'accepte pas (trop longue, par exemple). */
export class FormValueError extends Error {
  field: string;
  constructor(field: string, reason: string) {
    super(`Form field "${field}": ${reason}`);
    this.name = 'FormValueError';
    this.field = field;
  }
}
