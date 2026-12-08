// Harnesses for the order components and for the markup that the tests render. A harness reads
// what a user sees and acts as a user acts. The tests assert with `@harnessed-ts/should`.
import { ComponentHarness, Harness, testId } from '@harnessed-ts/core'

/** A harness whose host shows one line of text. */
abstract class TextHarness extends ComponentHarness {
  /** The text that the host shows, with the white space collapsed. */
  async text(): Promise<string> {
    return (await this.self.text()).replace(/\s+/g, ' ').trim()
  }
}

/** `<AddressLine>`: the city and the ZIP of an address. */
@Harness({ host: testId('address') })
export class AddressLineHarness extends TextHarness {}

/** `<KeptAddress>`: the city of an address that the component keeps in a field. */
@Harness({ host: testId('kept') })
export class KeptAddressHarness extends TextHarness {}

/** A test template: the edited invoice (currency and address). */
@Harness({ host: testId('invoice') })
export class InvoiceHarness extends TextHarness {}

/** A test template: the invoice record as the server sent it. */
@Harness({ host: testId('remote') })
export class RemoteInvoiceHarness extends TextHarness {}

/** A test template: the payment of an order. */
@Harness({ host: testId('payment') })
export class PaymentHarness extends TextHarness {}

/** A test template: one item of an order (SKU and quantity). */
@Harness({ host: testId('item') })
export class ItemHarness extends TextHarness {}

/** `<OrderEditor>`: the order values, the changed state and the edit buttons. */
@Harness({ host: testId('order-editor') })
export class OrderEditorHarness extends ComponentHarness {
  async total(): Promise<string> {
    return (await this.elementBy(testId('total')).text()).trim()
  }

  async city(): Promise<string> {
    return (await this.elementBy(testId('city')).text()).trim()
  }

  async address(): Promise<string> {
    return (await this.elementBy(testId('address')).text()).replace(/\s+/g, ' ').trim()
  }

  /** What changed: "address" or "-", then "record" or "-". */
  async changed(): Promise<string> {
    return (await this.elementBy(testId('dirty')).text()).replace(/\s+/g, ' ').trim()
  }

  async raiseTotal(): Promise<void> {
    await this.elementBy(testId('raise')).click()
  }

  async moveToOttawa(): Promise<void> {
    await this.elementBy(testId('move')).click()
  }

  async revertCity(): Promise<void> {
    await this.elementBy(testId('revert-city')).click()
  }

  async revertAll(): Promise<void> {
    await this.elementBy(testId('revert-all')).click()
  }
}
