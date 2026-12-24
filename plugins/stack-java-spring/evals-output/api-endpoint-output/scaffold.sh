#!/bin/sh
# An endpoint with a validated record, the owner in the query and no entity in the answer.
set -e
p=src/main/java/com/example/billing/internal
mkdir -p $p
cat > $p/Invoice.java <<'JAVA'
package com.example.billing.internal;
import jakarta.persistence.*;
@Entity class Invoice { @Id Long id; String owner; long totalCents; String note; }
JAVA
cat > $p/InvoiceRepository.java <<'JAVA'
package com.example.billing.internal;
import java.util.Optional;
import org.springframework.data.repository.Repository;
interface InvoiceRepository extends Repository<Invoice, Long> { Optional<Invoice> findByIdAndOwner(Long id, String owner); Invoice save(Invoice invoice); }
JAVA
cat > $p/InvoiceController.java <<'JAVA'
package com.example.billing.internal;
import java.security.Principal;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/invoices")
class InvoiceController {
  record InvoiceResponse(Long id, long totalCents, String note) {}
  private final InvoiceRepository invoices;
  InvoiceController(InvoiceRepository invoices) { this.invoices = invoices; }
  @GetMapping("/{id}")
  ResponseEntity<InvoiceResponse> get(@PathVariable Long id, Principal user) {
    return ResponseEntity.of(invoices.findByIdAndOwner(id, user.getName()).map(i -> new InvoiceResponse(i.id, i.totalCents, i.note)));
  }
}
JAVA
