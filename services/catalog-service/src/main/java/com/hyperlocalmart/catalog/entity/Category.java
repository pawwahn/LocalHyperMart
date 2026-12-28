package com.hyperlocalmart.catalog.entity;

import com.hyperlocalmart.common.domain.BaseAuditEntity;
import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "categories")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Category extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 100)
    private String name;

    private String description;

    @Column(name = "image_media_id")
    private UUID imageMediaId;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    /** Top-level category is null. A sub-category points at its category. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_id")
    private Category parent;

    /** Shop home aisle — only for top-level categories (parent is null). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_line_id")
    private CategoryLine categoryLine;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private CatalogItemStatus status;
}
