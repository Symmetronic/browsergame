const GROWTH = 2;

const INITIAL_CAPACITY = 256;

export class Writer {
  private bytes = new Uint8Array(INITIAL_CAPACITY);
  private view = new DataView(this.bytes.buffer);
  private length = 0;

  public u8(value: number): void {
    this.reserve(1);
    this.view.setUint8(this.length, value);
    this.length += 1;
  }

  public u16(value: number): void {
    this.reserve(Uint16Array.BYTES_PER_ELEMENT);
    this.view.setUint16(this.length, value);
    this.length += Uint16Array.BYTES_PER_ELEMENT;
  }

  public u32(value: number): void {
    this.reserve(Uint32Array.BYTES_PER_ELEMENT);
    this.view.setUint32(this.length, value);
    this.length += Uint32Array.BYTES_PER_ELEMENT;
  }

  public raw(data: Uint8Array): void {
    this.reserve(data.length);
    this.bytes.set(data, this.length);
    this.length += data.length;
  }

  public finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }

  private reserve(size: number): void {
    if (this.length + size <= this.bytes.length) {
      return;
    }
    const grown = new Uint8Array((this.length + size) * GROWTH);
    grown.set(this.bytes);
    this.bytes = grown;
    this.view = new DataView(grown.buffer);
  }
}

export class Reader {
  private readonly view: DataView;
  private offset = 0;

  public constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  public u8(): number {
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  public u16(): number {
    const value = this.view.getUint16(this.offset);
    this.offset += Uint16Array.BYTES_PER_ELEMENT;
    return value;
  }

  public u32(): number {
    const value = this.view.getUint32(this.offset);
    this.offset += Uint32Array.BYTES_PER_ELEMENT;
    return value;
  }

  public rest(): Uint8Array {
    return this.bytes.subarray(this.offset);
  }
}
