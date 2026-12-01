import type { TOC } from '@ember/component/template-only';
import type { Address } from 'example-ember-app/shapes';

// Gets the shape itself, not the record: it must still render again after a write.
const AddressLine: TOC<{ Args: { address: Address } }> = <template>
  <span data-test-address>{{@address.city}} {{@address.zip}}</span>
</template>;

export default AddressLine;
